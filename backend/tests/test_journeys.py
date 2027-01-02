import io
import time
from datetime import datetime, timedelta, timezone

import pandas as pd
import pytest

from api_integrations import MapsAPI, score_path_safety
from app_pkg.db import db_session
from app_pkg.models import IncidentReport, Journey
from app_pkg.routes.journeys import purge_expired
from ingest_ncrb_actuals import score_actuals_against_forecasts


@pytest.mark.parametrize("origin", ["https://localhost", "https://digarsingh.github.io"])
def test_public_clients_exclude_privileged_endpoints(client, origin):
    headers = {"Origin": origin, "Access-Control-Request-Method": "POST",
               "Access-Control-Request-Headers": "Content-Type, X-Client-Id"}
    for path in ("/api/safe-route", "/api/journeys/start", "/api/nearby-insights"):
        response = client.options(path, headers=headers)
        assert response.headers.get("Access-Control-Allow-Origin") == headers["Origin"]
        assert response.headers.get("Access-Control-Allow-Credentials") == "true"
    for path in ("/api/auth/login", "/api/admin/overview", "/upload", "/api/upload"):
        assert "Access-Control-Allow-Origin" not in client.options(path, headers=headers).headers
    assert client.get("/statistics", headers={"Origin": origin}).headers["Access-Control-Allow-Origin"] == origin
    for other in ("https://other.github.io", "https://digarsingh.github.io.example.org"):
        assert "Access-Control-Allow-Origin" not in client.get("/statistics", headers={"Origin": other}).headers


def test_journey_capabilities_expiry_and_checkin(client, monkeypatch):
    now = int(time.time())
    monkeypatch.setattr(time, "time", lambda: now)

    def call(action, token, **fields):
        return client.post("/api/journeys/" + action, json={"token": token, **fields})

    assert client.post("/api/journeys/start", json={"minutes": 1}).status_code == 400
    trip = client.post("/api/journeys/start", json={"minutes": 5}).get_json()
    owner, viewer = trip["owner"], trip["viewer"]
    assert call("fix", viewer, latitude=30, longitude=80).status_code == 410
    assert call("view", owner).status_code == 410
    assert call("fix", owner, latitude=95, longitude=80).status_code == 400
    assert call("fix", owner, latitude=30.123456, longitude=80).status_code == 200
    view = call("view", viewer)
    assert view.headers["Cache-Control"] == "no-store"
    assert view.json["latitude"] == 30.1235 and "owner" not in view.json
    now += 361
    purge_expired()
    with db_session() as session:
        assert session.query(Journey).one().latitude is None
    assert call("view", viewer).json["status"] == "missed"
    assert call("view", viewer).json["latitude"] is None
    assert call("check", owner).json["due"] == now + 300
    assert call("prompt", owner).json["due"] == now + 60
    assert call("arrived", owner).json["latitude"] is None
    assert call("fix", owner, latitude=30, longitude=80).status_code == 410
    assert call("view", viewer).json["status"] == "arrived"
    now += 301
    assert call("view", viewer).status_code == 410


def test_verified_insights_and_untruncated_admin_counts(auth_client):
    with db_session() as session:
        for i in range(55):
            session.add(IncidentReport(latitude=28.6315, longitude=77.2167, incident_type="sample",
                                       created_at=datetime.now(timezone.utc), verified=i == 0,
                                       status="VERIFIED" if i == 0 else "PENDING"))
    result = auth_client.post("/api/nearby-insights", json={"latitude": 28.6315, "longitude": 77.2167}).json
    assert result["total"] == len(result["recent"]) == sum(result["hours"]) == sum(result["days"]) == 1
    assert result["history"]["city"].lower() == "delhi"
    assert sum(result["history"]["days"]) > 0
    counts = auth_client.get("/api/admin/overview").json["counts"]
    assert counts["total_reports"] == counts["weekly"][0] == 55
    assert counts["pending_reports"] == 54
    assert counts["verified"] == 1


def test_nearby_alerts_use_distance_age_and_verification(client):
    with db_session() as session:
        ids = []
        for offset, hours, verified, status in (
            (0.001, 2, True, "VERIFIED"),
            (0.007, 3, True, "VERIFIED"),
            (0.010, 2, True, "VERIFIED"),
            (0.001, 25, True, "VERIFIED"),
            (0.001, 1, False, "VERIFIED"),
            (0.001, 1, True, "PENDING"),
        ):
            report = IncidentReport(latitude=28.6315 + offset, longitude=77.2167, incident_type="sample",
                                    created_at=datetime.now(timezone.utc) - timedelta(hours=hours),
                                    verified=verified, status=status)
            session.add(report)
            session.flush()
            ids.append(report.id)
    response = client.post("/api/nearby-insights", json={"latitude": 28.6315, "longitude": 77.2167})
    assert response.headers["Cache-Control"] == "no-store"
    assert response.json["total"] == 3
    assert set(response.json["recent"]) == set(ids[:2])
    assert response.json["recent_500m"] == ids[:1]


def test_road_steps_geometry_and_coverage(monkeypatch):
    assert score_path_safety([], []) == (None, 0, [])
    points = [[77 + i / 10000, 28] for i in range(202)]

    class Response:
        def raise_for_status(self):
            pass

        def json(self):
            return {"code": "Ok", "routes": [{"distance": 1000, "duration": 90,
                    "geometry": {"coordinates": points},
                    "legs": [{"steps": [{"name": "Park Road", "maneuver": {
                        "location": points[2], "type": "turn", "modifier": "right"}}]}]}]}

    def fetch(url, params, timeout):
        assert params["steps"] == "true"
        return Response()

    monkeypatch.setattr("api_integrations.requests.get", fetch)
    route = MapsAPI._osrm_route(28, 77, 28, 77.02, [{"lat": 28, "lng": 77}])["safest_route"]
    assert route["safety_score"] is None
    assert route["steps"][0]["point"] == [28, 77.0002]
    assert route["steps"][0]["instruction"] == "Turn right on Park Road"
    assert len(route["waypoints"]) == 202


def test_admin_template_covers_frozen_districts_without_placeholders(auth_client, app):
    response = auth_client.get("/api/ncrb/actuals-template")
    template = pd.read_csv(io.BytesIO(response.data))
    forecasts = app.extensions["ncrb_service"].forecast_df
    assert len(template) == len(forecasts)
    assert template["total_crimes"].isna().all()
    rejected = auth_client.post("/api/admin/ncrb/ingest-actuals", data={
        "file": (io.BytesIO(response.data), "blank.csv")
    })
    assert rejected.status_code == 400
    sample = template.head(2).copy()
    sample["total_crimes"] = [80, 100]
    report = score_actuals_against_forecasts(sample, forecasts)
    assert report["drift_status"] == "PARTIAL_COVERAGE"
    assert report["metrics"]["national_bias_pct"] is None
    assert report["metrics"]["persistence_mae"] is not None


@pytest.mark.parametrize("column", ["total_ipc", "total_cognizable_crimes"])
def test_drift_rejects_incompatible_category_totals(column):
    rows = [{"year": 2023, "state": "Delhi", "district": "East", column: 100}]
    with pytest.raises(ValueError, match="total_crimes"):
        score_actuals_against_forecasts(pd.DataFrame(rows), pd.DataFrame())


def test_drift_rejects_wrong_year_duplicates_and_negative_counts():
    row = dict(year=2023, state_name="Delhi", district_name="East", total_crimes=4)
    for rows in [[dict(row, year=2024)], [row, row], [dict(row, total_crimes=-1)]]:
        with pytest.raises(ValueError):
            score_actuals_against_forecasts(pd.DataFrame(rows), pd.DataFrame())
