"""Security & access-control regression tests (OWASP A01/A02/A03/A05/A07)."""

from __future__ import annotations

import io

from app_pkg.security import sanitize_csv_cell


class TestAdminAuthenticationAndRBAC:
    def test_upload_blocked_without_auth_header(self, client):
        """Regression test: missing X-Admin-Key previously bypassed authentication."""
        data = {"file": (io.BytesIO(b"City,Crime Description\nDelhi,Theft\n"), "test.csv")}
        r = client.post("/upload", data=data, content_type="multipart/form-data")
        assert r.status_code == 401

    def test_upload_blocked_with_old_hardcoded_key(self, client):
        data = {"file": (io.BytesIO(b"City,Crime Description\nDelhi,Theft\n"), "test.csv")}
        r = client.post(
            "/upload",
            data=data,
            headers={"X-Admin-Key": "crimesafe-admin-secret-2026"},
            content_type="multipart/form-data",
        )
        assert r.status_code == 401

    def test_admin_endpoints_require_auth(self, client):
        assert client.get("/api/admin/overview").status_code == 401
        assert client.get("/api/admin/audit-logs").status_code == 401
        assert client.get("/api/auth/me").status_code == 401
        assert client.patch("/api/admin/reports/1", json={"status": "VERIFIED"}).status_code == 401
        assert client.patch("/api/admin/sos/1", json={"status": "RESOLVED"}).status_code == 401

    def test_login_logout_and_moderation_flow(self, auth_client):
        me = auth_client.get("/api/auth/me")
        assert me.status_code == 200
        assert me.get_json()["user"]["username"] == "testadmin"

        # Create report then verify as admin
        rep = auth_client.post(
            "/api/report-incident",
            json={"latitude": 28.63, "longitude": 77.21, "incident_type": "Vandalism", "description": "Broken light"},
        )
        rid = rep.get_json()["report_id"]

        mod = auth_client.patch(f"/api/admin/reports/{rid}", json={"status": "VERIFIED"})
        assert mod.status_code == 200
        assert mod.get_json()["report"]["verified"] is True

        ov = auth_client.get("/api/admin/overview").get_json()
        assert ov["counts"]["total_reports"] >= 1
        assert len(ov["audit_logs"]) >= 1

        # Logout invalidates session
        lo = auth_client.post("/api/auth/logout")
        assert lo.status_code == 200
        assert auth_client.get("/api/auth/me").status_code == 401

    def test_wrong_password_returns_401(self, client):
        r = client.post("/api/auth/login", json={"username": "testadmin", "password": "wrong-password"})
        assert r.status_code == 401


class TestUploadValidationAndInjection:
    def test_upload_rejects_non_csv_extension(self, auth_client):
        data = {"file": (io.BytesIO(b"print('hi')"), "evil.py")}
        r = auth_client.post("/upload", data=data, content_type="multipart/form-data")
        assert r.status_code == 400

    def test_upload_accepts_valid_csv_and_records_audit(self, auth_client):
        csv_bytes = b"City,Crime Description,Latitude,Longitude\nDelhi,THEFT,28.63,77.21\nMumbai,ASSAULT,19.07,72.87\n"
        data = {"file": (io.BytesIO(csv_bytes), "../../safe_upload.csv")}
        r = auth_client.post("/upload", data=data, content_type="multipart/form-data")
        assert r.status_code == 200
        body = r.get_json()
        assert body["rows_detected"] == 2
        assert ".." not in body["filename"]

    def test_csv_formula_injection_sanitized(self):
        assert sanitize_csv_cell("=CMD|'/C calc'!A0").startswith("'=CMD")
        assert sanitize_csv_cell("+1+1").startswith("'+1+1")
        assert sanitize_csv_cell("-2+2").startswith("'-2+2")
        assert sanitize_csv_cell("@SUM(A1)").startswith("'@SUM")
        assert sanitize_csv_cell("Normal City") == "Normal City"

    def test_sql_injection_payloads_safe(self, client):
        payloads = ["'; DROP TABLE police_stations; --", "' OR '1'='1", "' UNION SELECT password_hash FROM admin_users --"]
        for p in payloads:
            r = client.get("/hotspots", query_string={"city": p})
            assert r.status_code == 200
            assert r.get_json()["count"] == 0

            sr = client.get("/api/police-stations", query_string={"city": p})
            assert sr.status_code == 200
            assert sr.get_json()["count"] == 0

    def test_security_headers_present(self, client):
        r = client.get("/api/health")
        assert r.headers.get("X-Content-Type-Options") == "nosniff"
        assert r.headers.get("X-Frame-Options") == "DENY"
        assert r.headers.get("Referrer-Policy") == "strict-origin-when-cross-origin"

    def test_auth_rate_limiting_triggers_429(self, client):
        statuses = [
            client.post("/api/auth/login", json={"username": "testadmin", "password": "bad"}).status_code
            for _ in range(12)
        ]
        assert 429 in statuses
