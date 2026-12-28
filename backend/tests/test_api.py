"""Integration tests for all public, geospatial, emergency, persistence, and analytics endpoints."""

from __future__ import annotations


class TestHealthAndMetadata:
    def test_root_and_health(self, client):
        r = client.get("/")
        assert r.status_code == 200
        assert r.get_json()["version"] == "3.0"

        h = client.get("/api/health")
        assert h.status_code == 200
        body = h.get_json()
        assert body["status"] == "healthy"
        assert body["model_loaded"] is True
        assert body["indexed_records"] >= 40000

    def test_data_sources_and_pipeline(self, client):
        ds = client.get("/api/data-sources")
        assert ds.status_code == 200
        assert ds.get_json()["success"] is True
        ps = client.get("/api/pipeline-status")
        assert ps.status_code == 200
        assert ps.get_json()["success"] is True


class TestPredictionAndGeospatial:
    def test_predict_in_coverage_delhi(self, client):
        res = client.post(
            "/predict-crime",
            headers={"X-Client-Id": "pytest-user"},
            json={
                "latitude": 28.6315,
                "longitude": 77.2167,
                "datetime": "2026-11-14T22:30:00",
            },
        )
        assert res.status_code == 200
        data = res.get_json()
        assert data["success"] is True
        assert data["is_sufficient"] is True
        pred = data["prediction"]
        assert 0.0 <= pred["probability"] <= 100.0
        assert pred["risk_level"] in {"Low Risk", "Medium Risk", "High Risk"}
        assert "uncertainty_interval" in pred
        assert len(pred["factors"]) == 4
        assert pred["local_crime_summary"]["total_incidents_in_5km"] > 0

        # History persistence check
        hist = client.get("/api/predictions", headers={"X-Client-Id": "pytest-user"})
        assert hist.status_code == 200
        assert hist.get_json()["count"] >= 1

        exp = client.get("/api/predictions/export", headers={"X-Client-Id": "pytest-user"})
        assert exp.status_code == 200
        assert "text/csv" in exp.content_type
        assert "probability_pct" in exp.get_data(as_text=True)

    def test_predict_outside_coverage_returns_insufficient_data(self, client):
        # Middle of Arabian Sea
        res = client.post("/predict-crime", json={"latitude": 15.0, "longitude": 62.0})
        assert res.status_code == 200
        data = res.get_json()
        assert data["is_sufficient"] is False
        assert data["data_coverage"] == "INSUFFICIENT"
        assert data["prediction"]["risk_level"] == "Insufficient Data"

    def test_predict_rejects_invalid_and_nan_coords(self, client):
        for payload in [{}, {"latitude": "bad", "longitude": 77}, {"latitude": 120, "longitude": 77}, {"latitude": 28, "longitude": 200}]:
            r = client.post("/predict-crime", json=payload)
            assert r.status_code == 400
            assert r.get_json()["success"] is False

    def test_place_search_and_reverse_geocode(self, client):
        sr = client.get("/api/search-location?q=Connaught")
        assert sr.status_code == 200
        results = sr.get_json()["results"]
        assert len(results) >= 1
        assert "Delhi" in results[0]["city"]

        rg = client.post("/api/reverse-geocode", json={"latitude": 30.3216, "longitude": 78.0386})
        assert rg.status_code == 200
        assert rg.get_json()["city"] == "Dehradun"

    def test_safe_route_is_deterministic_not_random(self, client):
        payload = {"origin_lat": 28.6315, "origin_lon": 77.2167, "dest_lat": 28.5494, "dest_lon": 77.2001}
        r1 = client.post("/api/safe-route", json=payload).get_json()["route"]
        r2 = client.post("/api/safe-route", json=payload).get_json()["route"]
        assert r1["safest_route"]["safety_score"] == r2["safest_route"]["safety_score"]
        assert r1["provider"] == "local_geodesic_estimate"
        assert len(r1["safest_route"]["waypoints"]) >= 5


class TestHotspotsEmergencyAndPreferences:
    def test_hotspots_and_geofences_dataset_backed(self, client):
        hs = client.get("/hotspots").get_json()
        assert hs["count"] == 30
        assert all("crime_count" in h and h["crime_count"] > 0 for h in hs["hotspots"])

        gf = client.get("/geofences").get_json()
        assert gf["total_geofences"] >= 1

        chk = client.post("/check-geofence-entry", json={"latitude": 28.6315, "longitude": 77.2167, "hour": 22})
        assert chk.status_code == 200
        assert chk.get_json()["success"] is True

    def test_emergency_station_lookup_and_sos_persistence(self, client):
        em = client.post("/emergency", json={"latitude": 30.3216, "longitude": 78.0386})
        assert em.status_code == 200
        body = em.get_json()
        assert len(body["stations"]) >= 3
        assert body["stations"][0]["city"] == "Dehradun"

        sos = client.post("/api/sos", json={"latitude": 30.3216, "longitude": 78.0386, "user_id": "tester-1"})
        assert sos.status_code == 201
        sos_body = sos.get_json()
        assert sos_body["nearest_stations"][0]["city"] == "Dehradun"
        assert sos_body["sos_id"] >= 1

    def test_incident_report_lifecycle(self, client):
        rep = client.post(
            "/api/report-incident",
            json={
                "latitude": 19.0596,
                "longitude": 72.8295,
                "incident_type": "Theft",
                "severity": "HIGH",
                "description": "Bicycle theft near station entrance",
            },
        )
        assert rep.status_code == 201
        listing = client.get("/api/user-reports").get_json()
        assert listing["count"] >= 1
        assert listing["reports"][0]["incident_type"] == "Theft"

    def test_saved_locations_crud(self, client):
        hdr = {"X-Client-Id": "fav-user"}
        created = client.post(
            "/api/saved-locations",
            headers=hdr,
            json={"label": "Home Sector", "latitude": 30.32, "longitude": 78.03, "city": "Dehradun"},
        )
        assert created.status_code == 201
        loc_id = created.get_json()["location"]["id"]

        listed = client.get("/api/saved-locations", headers=hdr).get_json()
        assert any(loc["id"] == loc_id for loc in listed["locations"])

        # Another client cannot delete it
        wrong = client.delete(f"/api/saved-locations/{loc_id}", headers={"X-Client-Id": "other-user"})
        assert wrong.status_code == 404

        deleted = client.delete(f"/api/saved-locations/{loc_id}", headers=hdr)
        assert deleted.status_code == 200


class TestAnalyticsAndHonestMetrics:
    def test_analytics_and_statistics_match_real_dataset(self, client):
        an = client.get("/api/analytics").get_json()
        assert an["total_incidents"] == 40980
        assert an["raw_incidents"] == 40160
        assert an["synthetic_extension_incidents"] == 820
        assert sum(an["category_breakdown"].values()) == 40980
        assert sum(an["hourly_distribution"].values()) == 40980
        assert sum(an["day_distribution"].values()) == 40980
        assert an["reporting_period"] == "2020 - 2024"

        st = client.get("/statistics").get_json()["statistics"]
        assert st["accuracy"] != 99.02  # Fake hardcoded value must be gone!
        assert st["total_crimes"] == 40980

        csv_res = client.get("/api/analytics/export")
        assert csv_res.status_code == 200
        assert "Delhi" in csv_res.get_data(as_text=True)

    def test_model_info_exposes_benchmarks(self, client):
        mi = client.get("/api/model-info").get_json()
        assert mi["success"] is True
        assert mi["feature_count"] == 21
        assert len(mi["metrics"]["classifier_benchmark"]) >= 5
        assert len(mi["metrics"]["volume_forecast_benchmark"]["candidates"]) >= 3
