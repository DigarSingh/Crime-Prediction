"""Real official NCRB district-level analytics, forecasts, and model metrics routes."""

from __future__ import annotations

import csv
import io
import math

from flask import Blueprint, Response, current_app, jsonify, request

from app_pkg.security import rate_limit, sanitize_csv_cell
from config import Config

bp = Blueprint("ncrb", __name__)


@bp.route("/api/ncrb/overview", methods=["GET"])
def ncrb_overview():
    svc = current_app.extensions["ncrb_service"]
    data = svc.get_overview()
    return jsonify(data), (200 if data.get("available") else 503)


@bp.route("/api/ncrb/states", methods=["GET"])
def ncrb_states():
    svc = current_app.extensions["ncrb_service"]
    if not svc.available:
        return jsonify({"success": False, "error": "NCRB dataset not loaded."}), 503
    states = svc.list_states()
    return jsonify({"success": True, "count": len(states), "states": states})


@bp.route("/api/ncrb/districts", methods=["GET"])
def ncrb_districts():
    svc = current_app.extensions["ncrb_service"]
    if not svc.available:
        return jsonify({"success": False, "error": "NCRB dataset not loaded."}), 503
    state = request.args.get("state")
    query = request.args.get("q")
    tier = request.args.get("tier")
    sort_by = request.args.get("sort_by", "forecast_2023_total")
    limit = request.args.get("limit", default=100, type=int)
    rows = svc.list_districts(state=state, query=query, tier=tier, sort_by=sort_by, limit=limit)
    return jsonify({"success": True, "count": len(rows), "districts": rows})


@bp.route("/api/ncrb/district/<int:state_code>/<int:district_code>", methods=["GET"])
def ncrb_district_detail(state_code: int, district_code: int):
    svc = current_app.extensions["ncrb_service"]
    detail = svc.get_district_detail(state_code, district_code)
    if not detail:
        return jsonify({"success": False, "error": "NCRB district not found."}), 404
    return jsonify({"success": True, **detail})


@bp.route("/api/ncrb/lookup", methods=["GET"])
def ncrb_lookup():
    svc = current_app.extensions["ncrb_service"]
    if not svc.available:
        return jsonify({"success": False, "error": "NCRB dataset not loaded."}), 503
    match = svc.lookup_for_location(
        district=request.args.get("district"),
        city=request.args.get("city"),
        state=request.args.get("state"),
    )
    if not match:
        return jsonify({"success": True, "matched": False, "district_intelligence": None})
    return jsonify({"success": True, "matched": True, "district_intelligence": match})


@bp.route("/api/ncrb/metrics", methods=["GET"])
def ncrb_metrics():
    svc = current_app.extensions["ncrb_service"]
    data = svc.get_metrics()
    return jsonify(data), (200 if data.get("available") else 503)


@bp.route("/api/ncrb/ensemble-report", methods=["GET"])
def ncrb_ensemble_report():
    svc = current_app.extensions["ncrb_service"]
    data = svc.get_ensemble_report()
    return jsonify(data), (200 if data.get("available") else 503)


@bp.route("/api/ncrb/predict", methods=["POST"])
@rate_limit(Config.RATE_LIMIT_PREDICT_PER_MIN, scope="ncrb-predict")
def ncrb_predict_live():
    svc = current_app.extensions["ncrb_service"]
    if not svc.available or svc.ensemble_bundle is None:
        return jsonify({"success": False, "error": "Hybrid ensemble artifact not loaded."}), 503

    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"success": False, "error": "Request body must be valid JSON."}), 400

    try:
        state_code = int(data["state_code"])
        district_code = int(data["district_code"])
    except (KeyError, ValueError, TypeError):
        return jsonify({"success": False, "error": "Integer state_code and district_code are required."}), 400

    shock_raw = data.get("growth_shock_pct", 0.0)
    try:
        growth_shock_pct = float(shock_raw)
    except (ValueError, TypeError):
        return jsonify({"success": False, "error": "growth_shock_pct must be numeric."}), 400
    if not math.isfinite(growth_shock_pct) or not (-80.0 <= growth_shock_pct <= 200.0):
        return jsonify({"success": False, "error": "growth_shock_pct must be finite and within [-80, 200]."}), 400

    custom_lag1_total = None
    if data.get("custom_lag1_total") is not None:
        try:
            custom_lag1_total = float(data["custom_lag1_total"])
        except (ValueError, TypeError):
            return jsonify({"success": False, "error": "custom_lag1_total must be numeric."}), 400
        if not math.isfinite(custom_lag1_total) or not (0.0 <= custom_lag1_total <= 500000.0):
            return jsonify({"success": False, "error": "custom_lag1_total must be finite and within [0, 500000]."}), 400

    result = svc.predict_live(
        state_code=state_code,
        district_code=district_code,
        growth_shock_pct=growth_shock_pct,
        custom_lag1_total=custom_lag1_total,
    )
    if result is None:
        return jsonify({"success": False, "error": "NCRB district not found."}), 404
    return jsonify({"success": True, "prediction": result})


@bp.route("/api/ncrb/historical", methods=["GET"])
def ncrb_historical():
    svc = current_app.extensions["ncrb_service"]
    data = svc.get_historical_ipc_summary(state=request.args.get("state"))
    return jsonify(data), (200 if data.get("available") else 503)


@bp.route("/api/ncrb/export", methods=["GET"])
def ncrb_export():
    svc = current_app.extensions["ncrb_service"]
    if not svc.available:
        return jsonify({"success": False, "error": "NCRB dataset not loaded."}), 503
    rows = svc.list_districts(
        state=request.args.get("state"),
        tier=request.args.get("tier"),
        query=request.args.get("q"),
        limit=850,
    )
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "state",
            "district",
            "actual_2022_total",
            "forecast_2023_total",
            "forecast_2023_low_90",
            "forecast_2023_high_90",
            "yoy_change_pct",
            "predicted_risk_tier",
            "high_risk_top25_prob",
            "forecast_2023_violent",
            "forecast_2023_women_child",
            "forecast_2023_cyber_financial",
            "forecast_2023_property",
            "confidence_label",
            "prediction_entropy",
            "ensemble_uncertainty_std",
        ]
    )
    for r in rows:
        writer.writerow(
            [
                sanitize_csv_cell(r["state_name"]),
                sanitize_csv_cell(r["district_name"]),
                r["actual_2022_total"],
                r["forecast_2023_total"],
                r["forecast_2023_low_90"],
                r["forecast_2023_high_90"],
                r["yoy_change_pct"],
                sanitize_csv_cell(r["predicted_risk_tier"]),
                r["high_risk_top25_prob"],
                r["forecast_2023_violent"],
                r["forecast_2023_women_child"],
                r["forecast_2023_cyber_financial"],
                r["forecast_2023_property"],
                sanitize_csv_cell(r.get("confidence_label", "")),
                r.get("prediction_entropy", ""),
                r.get("ensemble_uncertainty_std", ""),
            ]
        )
    return Response(
        buf.getvalue(),
        mimetype="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="ncrb_district_forecasts_2023.csv"'},
    )
