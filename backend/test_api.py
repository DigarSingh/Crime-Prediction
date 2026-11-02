"""
Backend Integration & Unit Test Suite
AI-Based Crime Prediction and Emergency Response System
Validates Spatio-Temporal Prediction, Reverse Geocoding, and Localized Sufficiency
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
        """Test /api/health returns component status."""
        response = self.client.get('/api/health')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.data.decode('utf-8'))
        self.assertEqual(data["status"], "healthy")
        self.assertTrue(data["model_loaded"])

    def test_03_predict_known_coordinates_delhi(self):
        """Test prediction for known coordinates (Connaught Place, Delhi Saturday 23:00)."""
        payload = {
            "latitude": 28.6315,
            "longitude": 77.2167,
            "accuracy": 15.0,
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
        self.assertTrue(data.get("is_sufficient", False))
        
        pred = data["prediction"]
        self.assertIn("probability", pred)
        self.assertIn("risk_level", pred)
        self.assertIn("resolved_location", pred)
        self.assertIn("local_crime_summary", pred)

        loc = pred["resolved_location"]
        self.assertIn("district", loc)
        self.assertIn("locality", loc)
        
        # Verify local crime summary counts
        summary = pred["local_crime_summary"]
        self.assertIn("counts_by_radius", summary)
        self.assertGreater(summary["counts_by_radius"].get("1km", 0), 0)
        print(f"\n[Test 03] Known Coords (Delhi): {pred['probability']}% | Locality: {loc.get('locality')} | 1km Count: {summary['counts_by_radius'].get('1km')}")

    def test_04_predict_different_times_dehradun(self):
        """Test prediction for Dehradun daylight Tuesday scenario (lower temporal vulnerability)."""
        payload = {
            "latitude": 30.3216,
            "longitude": 78.0386,
            "accuracy": 20.0,
            "hour": 10,
            "day_of_week": 1,
            "month": 4
        }
        response = self.client.post('/predict-crime',
                                    data=json.dumps(payload),
                                    content_type='application/json')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.data.decode('utf-8'))
        self.assertTrue(data["success"])
        self.assertTrue(data.get("is_sufficient", False))
        pred = data["prediction"]
        self.assertIn("probability", pred)
        print(f"[Test 04] Dehradun Daylight: {pred['probability']}% ({pred['risk_level']}) | Locality: {pred.get('resolved_location', {}).get('locality')}")

    def test_05_predict_invalid_coordinates(self):
        """Test prediction rejects invalid coordinate bounds (Lat 120.0, Lon 200.0)."""
        payload = {
            "latitude": 120.0,
            "longitude": 200.0
        }
        response = self.client.post('/predict-crime',
                                    data=json.dumps(payload),
                                    content_type='application/json')
        self.assertEqual(response.status_code, 400)
        data = json.loads(response.data.decode('utf-8'))
        self.assertFalse(data.get("success", True))
        self.assertIn("error", data)
        print(f"[Test 05] Invalid Coords Rejected: {data['error']}")

    def test_06_predict_outside_dataset_coverage(self):
        """Test prediction for location outside dataset coverage (Arabian Sea 20.0, 65.0)."""
        payload = {
            "latitude": 20.0,
            "longitude": 65.0
        }
        response = self.client.post('/predict-crime',
                                    data=json.dumps(payload),
                                    content_type='application/json')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.data.decode('utf-8'))
        self.assertTrue(data["success"])
        self.assertFalse(data.get("is_sufficient", True))
        self.assertEqual(data.get("data_coverage"), "INSUFFICIENT")
        expected_msg = "Insufficient historical crime data for a reliable localized estimate."
        self.assertEqual(data.get("message"), expected_msg)
        print(f"[Test 06] Outside Coverage Handled: '{data.get('message')}'")

    def test_07_reverse_geocode_endpoint(self):
        """Test /api/reverse-geocode endpoint converts coordinates to City, District, State, Locality."""
        payload = {
            "latitude": 19.0596,
            "longitude": 72.8295
        }
        response = self.client.post('/api/reverse-geocode',
                                    data=json.dumps(payload),
                                    content_type='application/json')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.data.decode('utf-8'))
        self.assertTrue(data.get("success", False))
        self.assertIn("city", data)
        self.assertIn("district", data)
        self.assertIn("state", data)
        self.assertIn("locality", data)
        self.assertIn("country", data)
        self.assertTrue(data.get("consistent", False))
        print(f"[Test 07] Reverse Geocode Resolved: {data['locality']}, {data['district']}, {data['city']}, {data['state']}")

    def test_08_local_crime_summary_endpoint(self):
        """Test /api/local-crime-summary returns multi-radius analysis (500m, 1km, 3km, 5km)."""
        payload = {
            "latitude": 12.9716,
            "longitude": 77.5946
        }
        response = self.client.post('/api/local-crime-summary',
                                    data=json.dumps(payload),
                                    content_type='application/json')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.data.decode('utf-8'))
        self.assertTrue(data.get("success", False))
        self.assertIn("counts_by_radius", data)
        self.assertIn("density_per_km2", data)
        self.assertIn("nearest_incidents", data)
        counts = data["counts_by_radius"]
        self.assertIn("500m", counts)
        self.assertIn("1km", counts)
        self.assertIn("3km", counts)
        self.assertIn("5km", counts)
        print(f"[Test 08] Bangalore Crime Summary: 500m={counts['500m']}, 1km={counts['1km']}, 3km={counts['3km']}, 5km={counts['5km']}")

    def test_09_emergency_police_station_finder(self):
        """Test /emergency finds nearest police station with Haversine distance."""
        payload = {
            "latitude": 28.6139,
            "longitude": 77.2090
        }
        response = self.client.post('/emergency',
                                    data=json.dumps(payload),
                                    content_type='application/json')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.data.decode('utf-8'))
        self.assertTrue(data.get("success", False))
        self.assertIn("nearest_police_station", data)
        self.assertIn("emergency_numbers", data)
        self.assertLess(data["nearest_police_station"]["distance_km"], 10.0)

    def test_10_upload_csv_validation(self):
        """Test secure dataset upload with CSV validation."""
        bad_data = {'file': (io.BytesIO(b'plain text'), 'test.txt')}
        resp_bad = self.client.post('/upload', data=bad_data, content_type='multipart/form-data')
        self.assertEqual(resp_bad.status_code, 400)

        good_data = {
            'file': (io.BytesIO(b"Crime Date,City,Latitude,Longitude,Crime Description\n2026-01-01,Delhi,28.6,77.2,Theft\n"), 'sample.csv')
        }
        resp_good = self.client.post('/upload', data=good_data, content_type='multipart/form-data')
        self.assertEqual(resp_good.status_code, 200)
        self.assertTrue(json.loads(resp_good.data.decode('utf-8')).get("success", False))

if __name__ == '__main__':
    unittest.main()
