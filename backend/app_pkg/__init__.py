"""
Application factory for CrimeSafe AI Flask 3.1 REST API.
"""

from __future__ import annotations

import logging
import os
from logging.handlers import RotatingFileHandler

from flask import Flask, jsonify
from flask_cors import CORS
from werkzeug.exceptions import HTTPException

from app_pkg.analytics_service import AnalyticsService
from app_pkg.auth import ensure_admin_from_env
from app_pkg.db import init_db
from app_pkg.ml_service import MLService
from app_pkg.ncrb_service import NCRBService
from app_pkg.routes import admin, analytics, emergency, health, journeys, ncrb, prediction, preferences, spatial
from app_pkg.security import apply_security_headers
from app_pkg.seed_data import seed_police_stations
from config import Config
from data_pipeline import DataPipeline
from geospatial_pipeline import GeospatialPipeline


def _configure_logging(app: Flask) -> None:
    root_logger = logging.getLogger()
    root_logger.setLevel(getattr(logging, Config.LOG_LEVEL, logging.INFO))
    if not any(isinstance(h, RotatingFileHandler) for h in root_logger.handlers):
        os.makedirs(os.path.dirname(Config.LOG_FILE), exist_ok=True)
        fh = RotatingFileHandler(Config.LOG_FILE, maxBytes=5 * 1024 * 1024, backupCount=3, encoding="utf-8")
        fh.setFormatter(logging.Formatter("%(asctime)s %(levelname)s [%(name)s] %(message)s"))
        root_logger.addHandler(fh)
    if not any(isinstance(h, logging.StreamHandler) and not isinstance(h, RotatingFileHandler) for h in root_logger.handlers):
        sh = logging.StreamHandler()
        sh.setFormatter(logging.Formatter("%(asctime)s %(levelname)s [%(name)s] %(message)s"))
        root_logger.addHandler(sh)
    app.logger.setLevel(getattr(logging, Config.LOG_LEVEL, logging.INFO))


def create_app(overrides: dict | None = None) -> Flask:
    """Create and configure a Flask application instance."""
    app = Flask(__name__)
    app.json.sort_keys = False
    Config.ensure_directories()

    app.config["SECRET_KEY"] = Config.SECRET_KEY
    app.config["UPLOAD_FOLDER"] = Config.UPLOAD_FOLDER
    app.config["MAX_CONTENT_LENGTH"] = Config.MAX_UPLOAD_BYTES
    app.config["TESTING"] = False
    app.config["DATABASE_URL"] = Config.DATABASE_URL
    app.config["START_PIPELINE"] = Config.ENABLE_DATA_PIPELINE

    if overrides:
        app.config.update(overrides)

    os.makedirs(app.config["UPLOAD_FOLDER"], exist_ok=True)
    _configure_logging(app)

    CORS(
        app,
        # Android and the public Pages site use only the public API. All Pages
        # projects under the same account share an origin, so exclude admin routes.
        resources={
            r"^/(?:api/(?:admin|auth|upload)|upload)(?:/|$)": {"origins": Config.CORS_ORIGINS},
            r"/.*": {"origins": [*Config.CORS_ORIGINS, "https://localhost", "https://digarsingh.github.io"]},
        },
        supports_credentials=True,
        allow_headers=["Content-Type", "Authorization", "X-Admin-Key", "X-Client-Id"],
        methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    )

    # Database initialization & idempotent seeding
    init_db(app.config["DATABASE_URL"])
    seed_police_stations()
    ensure_admin_from_env()

    # Core services stored in app.extensions (no module-level double init!)
    geo_pipeline = GeospatialPipeline(app.config.get("DATASET_PATH"))
    ml_service = MLService(app.config.get("MODEL_PATH"), app.config.get("METRICS_PATH"))
    analytics_service = AnalyticsService(geo_pipeline)
    ncrb_service = NCRBService()

    app.extensions["geo_pipeline"] = geo_pipeline
    app.extensions["ml_service"] = ml_service
    app.extensions["analytics_service"] = analytics_service
    app.extensions["ncrb_service"] = ncrb_service

    data_pipeline = None
    if app.config.get("START_PIPELINE") and not app.config.get("TESTING"):
        data_pipeline = DataPipeline(analytics_service.geofences, analytics_service.hotspots)
        try:
            data_pipeline.scheduler.add_job(
                journeys.purge_expired,
                "interval",
                minutes=1,
                id="journey_cleanup",
                name="Remove expired journeys and stale GPS fixes",
                max_instances=1,
                coalesce=True,
            )
            data_pipeline.start(run_initial_async=True)
        except Exception as exc:
            app.logger.warning("Data pipeline failed to start: %s", exc)
            data_pipeline = None
    app.extensions["data_pipeline"] = data_pipeline

    # Security headers
    app.after_request(apply_security_headers)

    # Clean JSON error handlers (never leak raw tracebacks in responses)
    @app.errorhandler(413)
    def handle_too_large(_err):
        max_mb = round(app.config["MAX_CONTENT_LENGTH"] / (1024 * 1024), 1)
        return jsonify({"success": False, "error": f"Uploaded file exceeds maximum limit of {max_mb} MB."}), 413

    @app.errorhandler(HTTPException)
    def handle_http_exception(err: HTTPException):
        return jsonify({"success": False, "error": err.description or err.name}), err.code or 500

    @app.errorhandler(Exception)
    def handle_unexpected_error(err: Exception):
        app.logger.exception("Unhandled server error: %s", err)
        return jsonify({"success": False, "error": "An internal server error occurred."}), 500

    # Register modular Blueprints
    app.register_blueprint(health.bp)
    app.register_blueprint(journeys.bp)
    app.register_blueprint(prediction.bp)
    app.register_blueprint(spatial.bp)
    app.register_blueprint(emergency.bp)
    app.register_blueprint(analytics.bp)
    app.register_blueprint(preferences.bp)
    app.register_blueprint(admin.bp)
    app.register_blueprint(ncrb.bp)

    return app
