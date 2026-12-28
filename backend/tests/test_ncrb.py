"""Tests for authentic official NCRB datasets, ML benchmarks, and /api/ncrb/* endpoints."""

from __future__ import annotations


class TestNCRBIntegration:
    def test_ncrb_overview_and_metrics(self, client):
        ov = client.get("/api/ncrb/overview")
        assert ov.status_code == 200
        body = ov.get_json()
        assert body["available"] is True
        assert body["summary"]["states_count"] == 36
        assert body["summary"]["districts_count"] >= 750
        assert len(body["yearly_series"]) == 7  # 2017..2022 + 2023 forecast
        assert body["yearly_series"][-1]["is_forecast"] is True

        m = client.get("/api/ncrb/metrics").get_json()["metrics"]
        assert m["volume_regression"]["metrics"]["r2_log"] > 0.89
        assert m["risk_tier_classification"]["metrics"]["accuracy"] > 0.80
        assert m["risk_tier_classification"]["metrics"]["roc_auc_ovr"] > 0.92
        assert m["binary_high_risk_detector"]["roc_auc"] > 0.92
        assert m["historical_2001_2014_validation"]["regression_histgb"]["r2_log"] > 0.95
        assert m["historical_2001_2014_validation"]["tier_classification_3class"]["accuracy"] > 0.90

    def test_ncrb_states_districts_and_detail(self, client):
        st = client.get("/api/ncrb/states").get_json()
        assert st["count"] == 36

        dl = client.get("/api/ncrb/districts?state=Maharashtra&limit=20").get_json()
        assert dl["count"] >= 10
        top = dl["districts"][0]
        detail = client.get(f"/api/ncrb/district/{top['state_code']}/{top['district_code']}")
        assert detail.status_code == 200
        dbody = detail.get_json()
        assert len(dbody["history_2017_2022"]) >= 5
        assert "forecast_2023_total" in dbody["forecast"]

    def test_ncrb_lookup_aliases_and_export(self, client):
        b = client.get("/api/ncrb/lookup?city=Bangalore&state=Karnataka").get_json()
        assert b["matched"] is True
        assert "Bengaluru" in b["district_intelligence"]["district"]

        d = client.get("/api/ncrb/lookup?city=Dehradun&state=Uttarakhand").get_json()
        assert d["matched"] is True
        assert d["district_intelligence"]["district"] == "Dehradun"

        exp = client.get("/api/ncrb/export?tier=High")
        assert exp.status_code == 200
        assert "text/csv" in exp.content_type
        csv_text = exp.get_data(as_text=True)
        assert "forecast_2023_total" in csv_text
        assert "confidence_label" in csv_text
        assert "prediction_entropy" in csv_text
        assert "ensemble_uncertainty_std" in csv_text

    def test_hybrid_ensemble_report_and_live_inference(self, client):
        rep_res = client.get("/api/ncrb/ensemble-report")
        assert rep_res.status_code == 200
        rep_body = rep_res.get_json()
        assert rep_body["available"] is True
        from pathlib import Path

        has_bundle = (Path(__file__).resolve().parent.parent / "models" / "ncrb_hybrid_ensemble.pkl").exists()
        if has_bundle:
            assert rep_body["live_inference_ready"] is True

        report = rep_body["report"]
        assert report["schema_version"] == 3
        assert report["artifact_size_mb"] > 0
        assert "Expanding-Window Temporal CV" in report["cv_strategy"]

        reg = report["regression_ensemble"]
        kinds_reg = {r["kind"] for r in reg["comparison_table"]}
        assert {"individual", "ensemble_equal", "ensemble_weighted", "ensemble_stacking", "ensemble_blending"}.issubset(kinds_reg)
        assert isinstance(reg["ensemble_beat_individual"], bool)
        assert reg["selected_test_metrics"]["r2_log"] > 0.91
        assert "diversity_matrix" in reg and len(reg["diversity_matrix"]["models"]) >= 5
        assert reg["latency"]["ensemble_single_p50_ms"] > 0

        clf = report["classification_ensemble"]
        kinds_clf = {r["kind"] for r in clf["comparison_table"]}
        assert {"individual", "ensemble_equal", "ensemble_weighted", "ensemble_stacking", "ensemble_blending"}.issubset(kinds_clf)
        assert clf["selected_test_metrics"]["roc_auc_ovr"] > 0.93
        assert clf["selected_test_metrics"]["ece"] < 0.05

        assert report["binary_ensemble"]["roc_auc"] > 0.94
        assert "conformal_mondrian_strata_coverage_2022" in reg
        assert reg["conformal_pi90_coverage_2022"] >= 0.85
        assert "category_ensembles" in report
        assert len(report["category_ensembles"]) == 4
        for cat_m in report["category_ensembles"].values():
            assert cat_m["ensemble_test_r2_log"] >= cat_m["ridge_test_r2_log"]

        if not has_bundle:
            return

        # Live inference baseline vs shocks (monotonicity check)
        d = client.get("/api/ncrb/lookup?city=Dehradun&state=Uttarakhand").get_json()["district_intelligence"]
        sc, dc = d["state_code"], d["district_code"]

        p_low = client.post("/api/ncrb/predict", json={"state_code": sc, "district_code": dc, "growth_shock_pct": -25.0})
        p_base = client.post("/api/ncrb/predict", json={"state_code": sc, "district_code": dc, "growth_shock_pct": 0.0})
        p_high = client.post("/api/ncrb/predict", json={"state_code": sc, "district_code": dc, "growth_shock_pct": 35.0})
        assert p_low.status_code == p_base.status_code == p_high.status_code == 200

        b_low = p_low.get_json()["prediction"]
        b_base = p_base.get_json()["prediction"]
        b_high = p_high.get_json()["prediction"]
        assert b_low["forecast_2023_total"] < b_base["forecast_2023_total"] < b_high["forecast_2023_total"]
        assert abs(sum(b_base["tier_probabilities"].values()) - 1.0) < 0.01
        assert 0.0 <= b_base["prediction_entropy"] <= 1.0
        assert b_base["confidence_label"] in {"High", "Moderate", "Low"}
        assert len(b_base["per_model_volume_predictions"]) >= 3
        assert b_base["inference_ms"] >= 0

        # Input validation & 404
        assert client.post("/api/ncrb/predict", json={"state_code": sc, "district_code": dc, "growth_shock_pct": 500}).status_code == 400
        assert client.post("/api/ncrb/predict", json={"state_code": "bad", "district_code": dc}).status_code == 400
        assert client.post("/api/ncrb/predict", json={"state_code": sc, "district_code": dc, "custom_lag1_total": -10}).status_code == 400
        assert client.post("/api/ncrb/predict", json={"state_code": 9999, "district_code": 9999}).status_code == 404

    def test_ensemble_downloader_rejects_http_and_bad_sha256(self, tmp_path, monkeypatch):
        from app_pkg.ncrb_service import _ensure_ensemble_artifact

        dest = tmp_path / "ncrb_hybrid_ensemble.pkl"
        assert _ensure_ensemble_artifact(dest, url="http://example.com/model.pkl") is False
        assert not dest.exists()

        class _FakeResp:
            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

            def raise_for_status(self):
                return None

            def iter_content(self, chunk_size=1024):
                yield b"tampered-bytes"

        import app_pkg.ncrb_service as ns

        monkeypatch.setattr(ns.requests, "get", lambda *a, **kw: _FakeResp())
        assert _ensure_ensemble_artifact(dest, url="https://example.com/m.pkl", expected_sha256="0" * 64) is False
        assert not dest.exists()
        assert not list(tmp_path.glob("*.part"))

    def test_drift_report_and_actuals_scoring(self, client, tmp_path):
        from pathlib import Path

        import pandas as pd

        from ingest_ncrb_actuals import ingest_actuals_csv

        # Read-only endpoint responds cleanly even before 2023 actuals exist
        dr = client.get("/api/ncrb/drift-report")
        assert dr.status_code == 200
        assert dr.get_json()["success"] is True

        # Admin-protected ingestion endpoint rejects unauthenticated uploads
        assert client.post("/api/admin/ncrb/ingest-actuals").status_code == 401

        # Unit test drift scoring in tmp_path (never modifies real data/models!)
        fc_path = Path(__file__).resolve().parent.parent / "data" / "ncrb_district_forecasts_2023.csv"
        fc = pd.read_csv(fc_path).head(40)
        fake_actuals = pd.DataFrame(
            {
                "year": 2023,
                "state_name": fc["state_name"],
                "district_name": fc["district_name"],
                "total_crimes": (fc["forecast_2023_total"] * 1.04).round().astype(int),
            }
        )
        fake_csv = tmp_path / "actuals_2023.csv"
        fake_actuals.to_csv(fake_csv, index=False)

        d_dir = tmp_path / "data"
        m_dir = tmp_path / "models"
        d_dir.mkdir()
        m_dir.mkdir()
        fc.to_csv(d_dir / "ncrb_district_forecasts_2023.csv", index=False)

        rep = ingest_actuals_csv(fake_csv, append_to_panel=False, retrain=False, data_dir=d_dir, models_dir=m_dir)
        assert rep["matched_districts"] == 40
        assert rep["drift_status"] == "OK"
        assert rep["metrics"]["r2_log"] > 0.99
        assert rep["metrics"]["pi90_actual_coverage"] >= 0.95
        assert (m_dir / "ncrb_drift_report.json").exists()

    def test_ncrb_historical_2001_2014(self, client):
        h = client.get("/api/ncrb/historical").get_json()
        assert h["available"] is True
        assert h["years"][0] == 2001
        assert h["years"][-1] == 2014

    def test_predict_crime_attaches_real_ncrb_forecast(self, client):
        res = client.post(
            "/predict-crime",
            json={"latitude": 30.3216, "longitude": 78.0386, "datetime": "2026-11-14T22:00:00"},
        )
        assert res.status_code == 200
        data = res.get_json()
        assert data["ncrb_district_intelligence"] is not None
        assert data["ncrb_district_intelligence"]["district"] == "Dehradun"
        assert data["ncrb_district_intelligence"]["forecast_2023_total"] > 0
