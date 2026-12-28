"""Dataset-backed analytics, statistics, model diagnostics, and CSV export routes."""

from __future__ import annotations

import csv
import io

from flask import Blueprint, Response, current_app, jsonify, request
from sqlalchemy import func, select

from app_pkg.db import db_session
from app_pkg.models import IncidentReport, PredictionHistory, SosAlert
from app_pkg.security import sanitize_csv_cell
from config import Config

bp = Blueprint("analytics", __name__)


@bp.route("/statistics", methods=["GET"])
def statistics():
    analytics_svc = current_app.extensions["analytics_service"]
    ml = current_app.extensions["ml_service"]
    data = analytics_svc.get_analytics(include_synthetic=True)
    if not data.get("success"):
        return jsonify(data), 500

    # Derive legacy-compatible structure with 100% REAL values (no fake 99.02%!)
    holdout_acc = ml.metrics.get("temporal_holdout", {}).get("accuracy")
    roc_auc = ml.metrics.get("temporal_holdout", {}).get("roc_auc")
    return jsonify(
        {
            "success": True,
            "model_status": "Loaded" if ml.model is not None else "Not loaded",
            "statistics": {
                "total_crimes": data["total_incidents"],
                "raw_crimes": data["raw_incidents"],
                "synthetic_extension_crimes": data["synthetic_extension_incidents"],
                "crime_types": data["category_breakdown"],
                "crimes_by_hour": data["hourly_distribution"],
                "high_risk_zones": data["high_risk_zones_active"],
                "clearance_rate_pct": data["clearance_rate_pct"],
                "cities_count": data["cities_count"],
                "reporting_period": data["reporting_period"],
                "accuracy": round(holdout_acc * 100.0, 2) if holdout_acc is not None else None,
                "roc_auc": roc_auc,
            },
        }
    )


@bp.route("/api/statistics", methods=["GET"])
def extended_statistics():
    analytics_svc = current_app.extensions["analytics_service"]
    pipeline = current_app.extensions.get("data_pipeline")
    data = analytics_svc.get_analytics(include_synthetic=True)

    with db_session() as session:
        report_count = session.execute(select(func.count(IncidentReport.id))).scalar_one()
        active_sos = session.execute(
            select(func.count(SosAlert.id)).where(SosAlert.status == "ACTIVE")
        ).scalar_one()
        prediction_count = session.execute(select(func.count(PredictionHistory.id))).scalar_one()

    return jsonify(
        {
            "success": True,
            "statistics": {
                "crime_data": {
                    "hotspots": len(analytics_svc.hotspots),
                    "geofences": len(analytics_svc.geofences),
                    "total_historical_crimes": data.get("total_incidents", 0),
                    "raw_crimes": data.get("raw_incidents", 0),
                    "synthetic_extension": data.get("synthetic_extension_incidents", 0),
                },
                "realtime_data": {
                    "user_reports": int(report_count),
                    "active_sos_alerts": int(active_sos),
                    "predictions_logged": int(prediction_count),
                },
                "api_integrations": Config.get_api_status(),
                "data_pipeline": pipeline.get_pipeline_status() if pipeline else None,
            },
        }
    )


@bp.route("/api/analytics", methods=["GET"])
def get_analytics():
    include_syn = request.args.get("include_synthetic", "true").lower() != "false"
    data = current_app.extensions["analytics_service"].get_analytics(include_synthetic=include_syn)
    return jsonify(data), (200 if data.get("success") else 500)


@bp.route("/api/analytics/export", methods=["GET"])
def export_analytics_csv():
    include_syn = request.args.get("include_synthetic", "true").lower() != "false"
    data = current_app.extensions["analytics_service"].get_analytics(include_synthetic=include_syn)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        ["city", "state", "incident_count", "volume_index_0_100", "violent_rate_pct", "clearance_rate_pct", "yoy_2022_2023", "is_synthetic_extension"]
    )
    for row in data.get("city_breakdown", []):
        writer.writerow(
            [
                sanitize_csv_cell(row["city"]),
                sanitize_csv_cell(row["state"]),
                row["count"],
                row["risk_score"],
                row["violent_rate_pct"],
                row["clearance_rate_pct"],
                sanitize_csv_cell(row["trend"]),
                row["is_synthetic_extension"],
            ]
        )
    return Response(
        buf.getvalue(),
        mimetype="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="crimesafe_city_analytics.csv"'},
    )


@bp.route("/api/model-info", methods=["GET"])
def get_model_info():
    ml = current_app.extensions["ml_service"]
    return jsonify(ml.get_model_info())
