"""
Backend Integration & Unit Test Suite
AI-Based Crime Prediction and Emergency Response System
"""
import sys
import os
import io
import json
import unittest

if sys.platform == 'win32':
    try:
        sys.stdout.reconfigure(encoding='utf-8', errors='replace')
        sys.stderr.reconfigure(encoding='utf-8', errors='replace')
    except Exception:
        pass

# Ensure backend directory is in path
sys.path.insert(0, os.path.dirname(__file__))

from simple_app import app

class BackendApiTestCase(unittest.TestCase):
    def setUp(self):
        self.app = app
        self.client = self.app.test_client()
        self.app.testing = True

    def test_01_root_endpoint(self):
        """Test root / route returns service status."""
        response = self.client.get('/')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.data.decode('utf-8'))
        self.assertIn("status", data)
        self.assertEqual(data["status"], "running")

    def test_02_health_endpoint(self):
        """Test /api/health returns detailed component health."""
        response = self.client.get('/api/health')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.data.decode('utf-8'))
        self.assertEqual(data["status"], "healthy")
        self.assertTrue(data["model_loaded"])

    def test_03_predict_high_risk(self):
        """Test prediction for high risk scenario (Delhi Saturday 23:00)."""
        payload = {
            "city": "Delhi",
            "latitude": 28.6139,
            "longitude": 77.2090,
            "hour": 23,
            "day_of_week": 5,
            "month": 3
        }
        response = self.client.post('/predict-crime',
                                    data=json.dumps(payload),
                                    content_type='application/json')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.data.decode('utf-8'))
        self.assertTrue(data["success"])
        pred = data["prediction"]
        self.assertIn("probability", pred)
        self.assertIn("risk_level", pred)
        self.assertIn("recommendations", pred)
        self.assertGreaterEqual(pred["probability"], 40.0)
        print(f"\n[Test] High Risk Scenario Probability: {pred['probability']}% ({pred['risk_level']})")

    def test_04_predict_low_risk(self):
        """Test prediction for low risk scenario (Dehradun Tuesday 09:00)."""
        payload = {
            "city": "Dehradun",
            "latitude": 30.3165,
            "longitude": 78.0322,
            "hour": 9,
            "day_of_week": 1,
            "month": 3
        }
        response = self.client.post('/predict-crime',
                                    data=json.dumps(payload),
                                    content_type='application/json')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.data.decode('utf-8'))
        self.assertTrue(data["success"])
        pred = data["prediction"]
        self.assertIn("probability", pred)
        self.assertIn("risk_level", pred)
        self.assertLess(pred["probability"], 50.0)
        print(f"[Test] Low Risk Scenario Probability: {pred['probability']}% ({pred['risk_level']})")

    def test_05_hotspots_endpoint(self):
        """Test /hotspots returns valid hotspot nodes."""
        response = self.client.get('/hotspots')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.data.decode('utf-8'))
        self.assertTrue(data.get("success", False))
        self.assertIn("hotspots", data)
        hotspots = data["hotspots"]
        self.assertIsInstance(hotspots, list)
        self.assertGreater(len(hotspots), 0)
        self.assertIn("lat", hotspots[0])
        self.assertIn("lng", hotspots[0])

    def test_06_geofences_and_check(self):
        """Test /geofences and geofence entry evaluation."""
        response = self.client.get('/geofences')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.data.decode('utf-8'))
        self.assertTrue(data.get("success", False))
        self.assertIn("geofences", data)
        self.assertGreater(len(data["geofences"]), 0)

        # Check entry inside Delhi geofence (28.7041, 77.1025)
        inside_check = {
            "latitude": 28.7041,
            "longitude": 77.1025
        }
        resp_check = self.client.post('/check-geofence-entry',
                                      data=json.dumps(inside_check),
                                      content_type='application/json')
        self.assertEqual(resp_check.status_code, 200)
        check_data = json.loads(resp_check.data.decode('utf-8'))
        self.assertTrue(check_data.get("inside_geofence", False))

    def test_07_emergency_endpoint(self):
        """Test /emergency calculates nearest emergency responders accurately."""
        payload = {
            "latitude": 28.6139,
            "longitude": 77.2090,
            "city": "Delhi"
        }
        response = self.client.post('/emergency',
                                    data=json.dumps(payload),
                                    content_type='application/json')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.data.decode('utf-8'))
        self.assertTrue(data.get("success", False))
        self.assertIn("nearest_police_station", data)
        self.assertIn("emergency_numbers", data)
        self.assertIn("distance_km", data["nearest_police_station"])
        self.assertGreater(len(data.get("stations", [])), 0)

    def test_08_model_info(self):
        """Test /api/model-info returns metadata and leakage-free features."""
        response = self.client.get('/api/model-info')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.data.decode('utf-8'))
        self.assertTrue(data.get("success", False))
        self.assertIn("features", data)
        self.assertIn("metrics", data)
        # Verify no post-crime features in feature list
        features = data["features"]
        self.assertNotIn("Police Deployed", features)
        self.assertNotIn("Case Closed", features)
        self.assertNotIn("Weapon Used", features)

    def test_09_analytics_endpoint(self):
        """Test /api/analytics returns aggregations."""
        response = self.client.get('/api/analytics')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.data.decode('utf-8'))
        self.assertTrue(data.get("success", False))
        self.assertIn("total_incidents", data)
        self.assertIn("category_breakdown", data)
        self.assertIn("hourly_distribution", data)
        self.assertIn("day_distribution", data)
        self.assertIn("city_breakdown", data)

    def test_10_upload_validation(self):
        """Test file upload validation on /upload."""
        # Non-csv upload should be rejected
        data = {
            'file': (io.BytesIO(b'some text content'), 'test.txt')
        }
        response = self.client.post('/upload', data=data, content_type='multipart/form-data')
        self.assertEqual(response.status_code, 400)

        # Valid CSV upload
        csv_content = b"Crime Date,City,Latitude,Longitude,Crime Description\n2025-01-01,Delhi,28.6,77.2,Theft\n"
        data_valid = {
            'file': (io.BytesIO(csv_content), 'sample_crime_update.csv')
        }
        response_valid = self.client.post('/upload', data=data_valid, content_type='multipart/form-data')
        self.assertEqual(response_valid.status_code, 200)
        resp_json = json.loads(response_valid.data.decode('utf-8'))
        self.assertTrue(resp_json.get("success", False))

if __name__ == '__main__':
    unittest.main()
