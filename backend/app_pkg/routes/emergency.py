"""Emergency response, SOS alerts, police stations & anonymous incident reporting routes."""

from __future__ import annotations

from flask import Blueprint, current_app, jsonify, request
from sqlalchemy import desc, select

from app_pkg.db import db_session
from app_pkg.models import IncidentReport, PoliceStation, SosAlert
from app_pkg.security import (
    ALLOWED_INCIDENT_TYPES,
    ALLOWED_SEVERITIES,
    parse_lat_lon,
    rate_limit,
    sanitize_client_id,
    sanitize_text,
)
from app_pkg.seed_data import EMERGENCY_NUMBERS
from config import Config
from notifications import notification_service

bp = Blueprint("emergency", __name__)


@bp.route("/emergency", methods=["POST"])
@rate_limit(Config.RATE_LIMIT_DEFAULT_PER_MIN, scope="emergency")
def find_nearest_police():
    data = request.get_json(silent=True) or {}
    lat, lon, err = parse_lat_lon(data)
    if err or lat is None or lon is None:
        return jsonify({"success": False, "error": err or "Invalid coordinates."}), 400

    analytics = current_app.extensions["analytics_service"]
    stations = analytics.find_nearest_stations(lat, lon, radius_km=50.0, limit=8)
    return jsonify(
        {
            "success": True,
            "status": "success",
            "stations": stations,
            "nearest_police_station": stations[0] if stations else None,
            "emergency_numbers": EMERGENCY_NUMBERS,
            "message": f"Found {len(stations)} verified police station(s) near your coordinates.",
            "user_location": {"latitude": lat, "longitude": lon},
        }
    )


@bp.route("/api/police-stations", methods=["GET"])
def list_police_stations():
    city = (request.args.get("city") or "").strip().lower()
    raw_q = (request.args.get("q") or "").strip().lower()
    tokens = [tok for tok in raw_q.replace(",", " ").split() if tok][:12]
    with db_session() as session:
        rows = session.execute(select(PoliceStation).order_by(PoliceStation.city, PoliceStation.name)).scalars().all()
        stations = [r.to_dict() for r in rows]
    if city:
        stations = [s for s in stations if city in s["city"].lower()]
    if tokens:
        scored: list[tuple[int, dict]] = []
        for s in stations:
            haystack = " ".join(
                [
                    s.get("name") or "",
                    s.get("city") or "",
                    s.get("address") or "",
                    s.get("officer_in_charge") or "",
                    " ".join(s.get("facilities") or []),
                ]
            ).lower()
            hits = sum(1 for tok in tokens if tok in haystack)
            if hits > 0:
                score = hits * 10 + (3 if raw_q in haystack else 0)
                s["search_score"] = score
                scored.append((score, s))
        scored.sort(key=lambda item: (-item[0], item[1]["city"], item[1]["name"]))
        stations = [item[1] for item in scored]
    return jsonify({"success": True, "count": len(stations), "stations": stations})


@bp.route("/api/report-incident", methods=["POST"])
@rate_limit(Config.RATE_LIMIT_SOS_PER_MIN, scope="report")
def report_incident():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"success": False, "error": "Request body must be JSON."}), 400

    lat, lon, err = parse_lat_lon(data)
    if err or lat is None or lon is None:
        return jsonify({"success": False, "error": err or "Invalid coordinates."}), 400

    incident_type = sanitize_text(data.get("incident_type"), max_len=80)
    if not incident_type:
        return jsonify({"success": False, "error": "incident_type is required."}), 400
    if incident_type not in ALLOWED_INCIDENT_TYPES:
        incident_type = "Other"

    severity = sanitize_text(data.get("severity", "MEDIUM"), max_len=20).upper()
    if severity not in ALLOWED_SEVERITIES:
        severity = "MEDIUM"

    description = sanitize_text(data.get("description", ""), max_len=1000)
    reporter_tag = sanitize_client_id(data.get("user_id") or request.headers.get("X-Client-Id"))

    geo = current_app.extensions["geo_pipeline"]
    loc = geo.reverse_geocode(lat, lon)

    with db_session() as session:
        report = IncidentReport(
            latitude=lat,
            longitude=lon,
            incident_type=incident_type,
            description=description,
            severity=severity,
            city=sanitize_text(loc.get("city"), 100) or None,
            locality=sanitize_text(loc.get("locality"), 150) or None,
            status="PENDING",
            verified=False,
            reporter_tag=reporter_tag,
        )
        session.add(report)
        session.flush()
        payload = report.to_dict()

    return (
        jsonify(
            {
                "success": True,
                "report_id": payload["id"],
                "message": "Anonymous incident report recorded for review.",
                "report": payload,
            }
        ),
        201,
    )


@bp.route("/api/user-reports", methods=["GET"])
def get_user_reports():
    status_filter = (request.args.get("status") or "").strip().upper()
    limit = min(100, max(1, request.args.get("limit", default=50, type=int)))
    with db_session() as session:
        stmt = select(IncidentReport).order_by(desc(IncidentReport.created_at)).limit(limit)
        if status_filter in {"PENDING", "VERIFIED", "DISMISSED"}:
            stmt = (
                select(IncidentReport)
                .where(IncidentReport.status == status_filter)
                .order_by(desc(IncidentReport.created_at))
                .limit(limit)
            )
        rows = [r.to_dict() for r in session.execute(stmt).scalars().all()]
    return jsonify({"success": True, "count": len(rows), "reports": rows})


@bp.route("/api/sos", methods=["POST"])
@rate_limit(Config.RATE_LIMIT_SOS_PER_MIN, scope="sos")
def trigger_sos():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"success": False, "error": "Request body must be JSON."}), 400

    lat, lon, err = parse_lat_lon(data)
    if err or lat is None or lon is None:
        return jsonify({"success": False, "error": err or "Invalid coordinates."}), 400

    user_ref = sanitize_client_id(data.get("user_id") or request.headers.get("X-Client-Id"))
    note = sanitize_text(data.get("note", ""), max_len=280)
    accuracy_m = None
    if data.get("accuracy") is not None:
        try:
            a = float(data["accuracy"])
            if 0 <= a <= 100000:
                accuracy_m = round(a, 1)
        except (ValueError, TypeError):
            accuracy_m = None

    analytics = current_app.extensions["analytics_service"]
    nearest = analytics.find_nearest_stations(lat, lon, radius_km=50.0, limit=5)
    nearest_name = nearest[0]["name"] if nearest else None

    with db_session() as session:
        sos = SosAlert(
            latitude=lat,
            longitude=lon,
            accuracy_m=accuracy_m,
            user_ref=user_ref,
            status="ACTIVE",
            note=note,
            responders_notified=0,
            nearest_station_name=nearest_name,
        )
        session.add(sos)
        session.flush()
        sos_dict = sos.to_dict()

    fcm_tokens = data.get("fcm_tokens")
    notified = 0
    if isinstance(fcm_tokens, list) and fcm_tokens:
        safe_tokens = [str(t) for t in fcm_tokens[:20] if isinstance(t, str)]
        notified = notification_service.send_sos_alert(sos_dict, safe_tokens)
        if notified > 0:
            with db_session() as session:
                obj = session.get(SosAlert, sos_dict["id"])
                if obj:
                    obj.responders_notified = notified
            sos_dict["responders_notified"] = notified

    current_app.logger.warning(
        "SOS beacon logged id=%s lat=%.4f lon=%.4f nearest=%s",
        sos_dict["id"],
        lat,
        lon,
        nearest_name,
    )

    return (
        jsonify(
            {
                "success": True,
                "sos_id": sos_dict["id"],
                "message": "SOS event logged locally. Dial 112 immediately for physical emergency dispatch.",
                "responders_notified": notified,
                "nearest_stations": nearest,
                "emergency_numbers": EMERGENCY_NUMBERS,
                "dispatch_notice": "No live police CAD webhook is connected; please call 112 or the station directly.",
            }
        ),
        201,
    )
