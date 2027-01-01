"""Health, API metadata, data sources, and pipeline status routes."""

from __future__ import annotations

from datetime import datetime, timezone

from flask import Blueprint, current_app, jsonify
from sqlalchemy import text

from app_pkg.db import get_engine
from config import Config
from data_pipeline import DATA_SOURCES

bp = Blueprint("health", __name__)


@bp.route("/", methods=["GET"])
def home():
    ml = current_app.extensions["ml_service"]
    return jsonify(
        {
            "name": "CrimeSafe AI API",
            "version": "3.0",
            "status": "running",
            "model_status": "loaded" if ml.model is not None else "not_loaded",
            "model_name": ml.selected_model_name,
            "disclaimer": "Prediction does not equal accusation. Statistical estimates for situational safety awareness only.",
        }
    )


@bp.route("/test", methods=["GET"])
def test_endpoint():
    ml = current_app.extensions["ml_service"]
    return jsonify(
        {
            "success": True,
            "message": "API is operational",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "model_status": "Loaded" if ml.model is not None else "Not loaded",
        }
    )


@bp.route("/api/health", methods=["GET"])
def health_check():
    ml = current_app.extensions["ml_service"]
    geo = current_app.extensions["geo_pipeline"]
    pipeline = current_app.extensions.get("data_pipeline")
    db_status = "connected"
    db_ok = True
    try:
        with get_engine().connect() as conn:
            conn.execute(text("SELECT 1"))
    except Exception:
        current_app.logger.exception("Database health check failed")
        db_status = "error"
        db_ok = False

    payload = {
        "status": "healthy" if db_ok else "degraded",
        "version": "3.5",
        "journey_cleanup": bool(
            pipeline and pipeline.is_running and pipeline.scheduler.get_job("journey_cleanup")
        ),
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "model_loaded": ml.model is not None,
        "model_name": ml.selected_model_name,
        "indexed_records": int(len(geo.df)) if geo.df is not None else 0,
        "pipeline_active": bool(pipeline and pipeline.is_running),
        "database": db_status,
        "neon_services": Config.get_neon_status(),
    }
    return jsonify(payload), (200 if db_ok else 503)


@bp.route("/api/data-sources", methods=["GET"])
def get_data_sources():
    return jsonify(
        {
            "success": True,
            "data_sources": DATA_SOURCES,
            "api_status": Config.get_api_status(),
        }
    )


@bp.route("/api/pipeline-status", methods=["GET"])
def get_pipeline_status():
    pipeline = current_app.extensions.get("data_pipeline")
    if pipeline:
        return jsonify({"success": True, "pipeline": pipeline.get_pipeline_status()})
    return jsonify(
        {
            "success": True,
            "pipeline": {
                "running": False,
                "api_status": Config.get_api_status(),
                "last_updates": {},
                "scheduled_jobs": [],
            },
        }
    )
