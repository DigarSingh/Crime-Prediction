"""Prediction, reverse/forward geocoding, local crime summary, safe-route & history routes."""

from __future__ import annotations

import csv
import io
from datetime import datetime, timezone

from flask import Blueprint, Response, current_app, jsonify, request
from sqlalchemy import desc, select

from api_integrations import MapsAPI
from app_pkg.db import db_session
from app_pkg.models import PredictionHistory
from app_pkg.security import (
    parse_lat_lon,
    rate_limit,
    sanitize_client_id,
    sanitize_csv_cell,
)
from config import Config

bp = Blueprint("prediction", __name__)


def _parse_temporal_fields(data: dict) -> tuple[int, int, int]:
    now = datetime.now()
    dt_raw = data.get("datetime")
    if dt_raw:
        try:
            dt = datetime.fromisoformat(str(dt_raw).replace("Z", ""))
            return dt.hour, dt.weekday(), dt.month  # Python: 0=Monday .. 6=Sunday
        except ValueError:
            pass
    try:
        hour = max(0, min(23, int(data.get("hour", now.hour))))
    except (ValueError, TypeError):
        hour = now.hour
    try:
        dow = max(0, min(6, int(data.get("day_of_week", now.weekday()))))
    except (ValueError, TypeError):
        dow = now.weekday()
    try:
        month = max(1, min(12, int(data.get("month", now.month))))
    except (ValueError, TypeError):
        month = now.month
    return hour, dow, month


@bp.route("/predict", methods=["POST"])
@bp.route("/predict-crime", methods=["POST"])
@rate_limit(Config.RATE_LIMIT_PREDICT_PER_MIN, scope="predict")
def predict_crime():
    ml = current_app.extensions["ml_service"]
    geo = current_app.extensions["geo_pipeline"]

    if ml.model is None:
        return jsonify({"success": False, "error": "Model not loaded. Run train_model.py first."}), 503

    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"success": False, "error": "Request body must be valid JSON."}), 400

    lat, lon, err = parse_lat_lon(data)
    if err or lat is None or lon is None:
        return jsonify({"success": False, "error": err or "Invalid coordinates."}), 400

    gps_accuracy = None
    if data.get("accuracy") is not None:
        try:
            acc = float(data["accuracy"])
            if 0 <= acc <= 100000:
                gps_accuracy = round(acc, 1)
        except (ValueError, TypeError):
            gps_accuracy = None

    hour, day_of_week, month = _parse_temporal_fields(data)
    client_id = sanitize_client_id(request.headers.get("X-Client-Id") or data.get("client_id"))

    resolved_loc = geo.reverse_geocode(lat, lon)
    ncrb_svc = current_app.extensions.get("ncrb_service")
    is_geo_matched = bool(resolved_loc.get("consistent")) or (
        resolved_loc.get("source") == "nominatim" and str(resolved_loc.get("country", "")).lower() == "india"
    )
    ncrb_info = (
        ncrb_svc.lookup_for_location(
            district=resolved_loc.get("district"),
            city=resolved_loc.get("city"),
            state=resolved_loc.get("state"),
        )
        if (ncrb_svc and ncrb_svc.available and is_geo_matched)
        else None
    )
    spatial_summary = geo.analyze_location(lat, lon)
    if not spatial_summary.get("success", False):
        return jsonify({"success": False, "error": spatial_summary.get("error", "Spatial query failed.")}), 400

    if not spatial_summary.get("is_sufficient", True):
        insufficient_msg = (
            "No synthetic street-level benchmark records within 5 km; official NCRB district forecast attached below."
            if ncrb_info
            else "Insufficient historical crime data for a reliable localized estimate."
        )
        _persist_history(
            client_id=client_id,
            lat=lat,
            lon=lon,
            resolved_loc=resolved_loc,
            probability=0.0,
            risk_level=f"NCRB {ncrb_info['predicted_risk_tier']} Risk" if ncrb_info else "Insufficient Data",
            coverage="DISTRICT_ONLY" if ncrb_info else "INSUFFICIENT",
            is_sufficient=bool(ncrb_info),
            hour=hour,
            dow=day_of_week,
            month=month,
            counts=spatial_summary.get("counts_by_radius", {}),
        )
        return jsonify(
            {
                "success": True,
                "is_sufficient": False,
                "data_coverage": "DISTRICT_ONLY" if ncrb_info else "INSUFFICIENT",
                "message": insufficient_msg,
                "resolved_location": resolved_loc,
                "ncrb_district_intelligence": ncrb_info,
                "location": {"latitude": lat, "longitude": lon, "accuracy": gps_accuracy},
                "local_crime_summary": spatial_summary,
                "prediction": {
                    "probability": 0.0,
                    "risk_level": "Insufficient Data",
                    "color": "gray",
                    "alert": False,
                    "is_sufficient": False,
                    "data_coverage": "DISTRICT_ONLY" if ncrb_info else "INSUFFICIENT",
                    "message": insufficient_msg,
                    "resolved_location": resolved_loc,
                    "ncrb_district_intelligence": ncrb_info,
                    "local_crime_summary": spatial_summary,
                    "location": {"latitude": lat, "longitude": lon, "accuracy": gps_accuracy},
                    "recommendations": [
                        "Location lies outside the 30-city street-level BallTree index.",
                        "Refer to the attached official NCRB district-level forecast when available, or dial 112 in emergencies.",
                    ],
                },
                "disclaimer": "Prediction does not equal accusation. Outside 5 km local index coverage threshold.",
                "timestamp": datetime.now(timezone.utc).isoformat(),
            }
        )

    pred = ml.predict(
        latitude=lat,
        longitude=lon,
        hour=hour,
        day_of_week=day_of_week,
        month=month,
        spatial_summary=spatial_summary,
        city_name=resolved_loc.get("city"),
    )
    pred["is_sufficient"] = True
    pred["data_coverage"] = spatial_summary["data_coverage"]
    pred["resolved_location"] = resolved_loc
    pred["ncrb_district_intelligence"] = ncrb_info
    pred["local_crime_summary"] = spatial_summary
    pred["location"] = {"latitude": lat, "longitude": lon, "accuracy": gps_accuracy}

    _persist_history(
        client_id=client_id,
        lat=lat,
        lon=lon,
        resolved_loc=resolved_loc,
        probability=pred["probability"],
        risk_level=pred["risk_level"],
        coverage=spatial_summary["data_coverage"],
        is_sufficient=True,
        hour=hour,
        dow=day_of_week,
        month=month,
        counts=spatial_summary.get("counts_by_radius", {}),
    )

    return jsonify(
        {
            "success": True,
            "is_sufficient": True,
            "data_coverage": spatial_summary["data_coverage"],
            "prediction": pred,
            "resolved_location": resolved_loc,
            "ncrb_district_intelligence": ncrb_info,
            "local_crime_summary": spatial_summary,
            "disclaimer": "Prediction does not equal accusation. Statistical estimate for situational safety awareness only.",
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
    )


def _persist_history(
    *,
    client_id: str,
    lat: float,
    lon: float,
    resolved_loc: dict,
    probability: float,
    risk_level: str,
    coverage: str,
    is_sufficient: bool,
    hour: int,
    dow: int,
    month: int,
    counts: dict,
) -> None:
    try:
        with db_session() as session:
            session.add(
                PredictionHistory(
                    client_id=client_id,
                    latitude=lat,
                    longitude=lon,
                    locality=str(resolved_loc.get("locality", ""))[:150] or None,
                    city=str(resolved_loc.get("city", ""))[:100] or None,
                    state=str(resolved_loc.get("state", ""))[:100] or None,
                    probability=float(probability),
                    risk_level=risk_level,
                    data_coverage=coverage,
                    is_sufficient=is_sufficient,
                    hour=hour,
                    day_of_week=dow,
                    month=month,
                    crimes_1km=int(counts.get("1km", 0)),
                    crimes_5km=int(counts.get("5km", 0)),
                )
            )
    except Exception:
        current_app.logger.warning("Failed persisting prediction history row.")


@bp.route("/api/predictions", methods=["GET"])
def list_predictions():
    client_id = sanitize_client_id(request.headers.get("X-Client-Id") or request.args.get("client_id"))
    limit = min(100, max(1, request.args.get("limit", default=20, type=int)))
    with db_session() as session:
        stmt = (
            select(PredictionHistory)
            .where(PredictionHistory.client_id == client_id)
            .order_by(desc(PredictionHistory.created_at))
            .limit(limit)
        )
        rows = [r.to_dict() for r in session.execute(stmt).scalars().all()]
    return jsonify({"success": True, "count": len(rows), "predictions": rows})


@bp.route("/api/predictions/export", methods=["GET"])
def export_predictions():
    client_id = sanitize_client_id(request.headers.get("X-Client-Id") or request.args.get("client_id"))
    with db_session() as session:
        rows = (
            session.execute(
                select(PredictionHistory)
                .where(PredictionHistory.client_id == client_id)
                .order_by(desc(PredictionHistory.created_at))
                .limit(200)
            )
            .scalars()
            .all()
        )
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "timestamp",
            "locality",
            "city",
            "state",
            "latitude",
            "longitude",
            "probability_pct",
            "risk_level",
            "data_coverage",
            "crimes_1km",
            "crimes_5km",
            "hour",
            "day_of_week_0_mon",
            "month",
        ]
    )
    for r in rows:
        writer.writerow(
            [
                sanitize_csv_cell(r.created_at.isoformat() if r.created_at else ""),
                sanitize_csv_cell(r.locality),
                sanitize_csv_cell(r.city),
                sanitize_csv_cell(r.state),
                r.latitude,
                r.longitude,
                r.probability,
                sanitize_csv_cell(r.risk_level),
                sanitize_csv_cell(r.data_coverage),
                r.crimes_1km,
                r.crimes_5km,
                r.hour,
                r.day_of_week,
                r.month,
            ]
        )
    return Response(
        buf.getvalue(),
        mimetype="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="crimesafe_prediction_history.csv"'},
    )


@bp.route("/api/reverse-geocode", methods=["POST"])
@rate_limit(Config.RATE_LIMIT_DEFAULT_PER_MIN, scope="geocode")
def api_reverse_geocode():
    data = request.get_json(silent=True) or {}
    lat, lon, err = parse_lat_lon(data)
    if err or lat is None or lon is None:
        return jsonify({"success": False, "error": err or "Invalid coordinates."}), 400
    resolved = current_app.extensions["geo_pipeline"].reverse_geocode(lat, lon)
    return jsonify(resolved), (200 if resolved.get("success") else 400)


@bp.route("/api/search-location", methods=["GET"])
@rate_limit(60, scope="place-search")
def api_search_location():
    q = (request.args.get("q") or "").strip()
    if len(q) < 2:
        return jsonify({"success": True, "results": []})
    limit = min(10, max(1, request.args.get("limit", default=6, type=int)))
    results = current_app.extensions["geo_pipeline"].search_places(q, limit=limit)
    return jsonify({"success": True, "count": len(results), "results": results})


@bp.route("/api/local-crime-summary", methods=["POST"])
@rate_limit(Config.RATE_LIMIT_DEFAULT_PER_MIN, scope="local-summary")
def api_local_crime_summary():
    data = request.get_json(silent=True) or {}
    lat, lon, err = parse_lat_lon(data)
    if err or lat is None or lon is None:
        return jsonify({"success": False, "error": err or "Invalid coordinates."}), 400
    summary = current_app.extensions["geo_pipeline"].analyze_location(lat, lon)
    return jsonify(summary), (200 if summary.get("success") else 400)


@bp.route("/api/safe-route", methods=["POST"])
@rate_limit(30, scope="safe-route")
def get_safe_route():
    data = request.get_json(silent=True) or {}
    o_lat, o_lon, o_err = parse_lat_lon({"latitude": data.get("origin_lat"), "longitude": data.get("origin_lon")}) if ("origin_lat" in data and "origin_lon" in data) else (None, None, "Missing origin coordinates.")
    d_lat, d_lon, d_err = parse_lat_lon({"latitude": data.get("dest_lat"), "longitude": data.get("dest_lon")}) if ("dest_lat" in data and "dest_lon" in data) else (None, None, "Missing destination coordinates.")
    if o_err or o_lat is None or o_lon is None:
        return jsonify({"success": False, "error": o_err}), 400
    if d_err or d_lat is None or d_lon is None:
        return jsonify({"success": False, "error": d_err}), 400

    analytics = current_app.extensions["analytics_service"]
    route_data = MapsAPI.get_safe_route(o_lat, o_lon, d_lat, d_lon, analytics.hotspots)
    return jsonify({"success": True, "route": route_data})
