"""Spatial hotspots and dynamic geofence routes backed by AnalyticsService & DB throttling."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from flask import Blueprint, current_app, jsonify, request
from sqlalchemy import delete, select

from app_pkg.db import db_session
from app_pkg.models import AlertThrottle, IncidentReport
from app_pkg.security import parse_lat_lon, rate_limit, sanitize_client_id
from config import Config
from geospatial_pipeline import haversine_distance

bp = Blueprint("spatial", __name__)


@bp.post("/api/nearby-insights")
@rate_limit(30, scope="nearby-insights")
def nearby_insights():
    """Aggregate by submission time in IST. No coordinates or free text in the output."""
    data = request.get_json(silent=True)
    lat, lon, error = parse_lat_lon(data if isinstance(data, dict) else {})
    if error:
        return jsonify(error=error), 400
    now = datetime.now(timezone.utc)
    recent = []
    recent_500m = []
    total = within_500m = 0
    hours = [0] * 24
    days = [0] * 7
    with db_session() as session:
        rows = session.scalars(select(IncidentReport).where(
            IncidentReport.status == "VERIFIED", IncidentReport.verified.is_(True),
            IncidentReport.created_at.between(now - timedelta(days=30), now),
            IncidentReport.latitude.between(lat - 0.01, lat + 0.01),
        ))
        for report in rows:
            distance = haversine_distance(lat, lon, report.latitude, report.longitude)
            if distance > 1:
                continue
            total += 1
            within_500m += int(distance <= 0.5)
            stamp = report.created_at
            if stamp.tzinfo is None:
                stamp = stamp.replace(tzinfo=timezone.utc)
            local = stamp.astimezone(timezone(timedelta(hours=5, minutes=30)))
            hours[local.hour] += 1
            days[local.weekday()] += 1
            if stamp >= now - timedelta(hours=24):
                recent.append(report.id)
                if distance <= 0.5:
                    recent_500m.append(report.id)

    geo = current_app.extensions["geo_pipeline"]
    nearest = geo.find_nearest_indexed_locality(lat, lon)
    history = None
    if nearest and nearest["distance_km"] <= 10 and geo.df is not None:
        city = nearest["City_Clean"]
        frame = geo.df[geo.df["City_Clean"] == city]
        if {"hour", "day_of_week", "year"}.issubset(frame.columns) and not frame.empty:
            history = {
                "city": str(city).title(),
                "years": [int(frame["year"].min()), int(frame["year"].max())],
                "hours": frame["hour"].value_counts().reindex(range(24), fill_value=0).astype(int).tolist(),
                "days": frame["day_of_week"].value_counts().reindex(range(7), fill_value=0).astype(int).tolist(),
            }
    stations = current_app.extensions["analytics_service"].find_nearest_stations(lat, lon, 10, 3)
    result = jsonify(total=total, within_500m=within_500m, hours=hours, days=days,
                     recent=recent, recent_500m=recent_500m, history=history,
                     stations=[s for s in stations if s["distance_km"] <= 10])
    result.headers["Cache-Control"] = "no-store"
    return result


def _should_trigger_alert(user_ref: str, geofence_id: str) -> bool:
    cutoff = datetime.now(timezone.utc) - timedelta(seconds=Config.ALERT_THROTTLE_SECONDS)
    with db_session() as session:
        session.execute(delete(AlertThrottle).where(AlertThrottle.alerted_at < cutoff))
        recent = session.execute(
            select(AlertThrottle.id).where(
                AlertThrottle.user_ref == user_ref,
                AlertThrottle.geofence_id == geofence_id,
            )
        ).scalar_one_or_none()
        if recent is not None:
            return False
        session.add(AlertThrottle(user_ref=user_ref, geofence_id=geofence_id))
        return True


@bp.route("/hotspots", methods=["GET"])
def get_hotspots():
    analytics = current_app.extensions["analytics_service"]
    city_filter = (request.args.get("city") or "").strip().lower()
    risk_filter = (request.args.get("risk_level") or "").strip().lower()
    items = analytics.hotspots
    if city_filter:
        items = [h for h in items if city_filter in h["city"].lower() or city_filter in h.get("state", "").lower()]
    if risk_filter:
        items = [h for h in items if h["risk_level"].lower() == risk_filter]
    return jsonify(
        {
            "success": True,
            "count": len(items),
            "hotspots": items,
            "message": f"Computed {len(items)} dataset-backed crime hotspots",
        }
    )


@bp.route("/geofences", methods=["GET"])
def get_geofences():
    analytics = current_app.extensions["analytics_service"]
    gfs = analytics.geofences
    high_count = sum(1 for g in gfs if g["risk_level"] == "High Risk")
    med_count = sum(1 for g in gfs if g["risk_level"] == "Medium Risk")
    low_count = sum(1 for g in gfs if g["risk_level"] == "Low Risk")
    return jsonify(
        {
            "success": True,
            "total_geofences": len(gfs),
            "geofences": gfs,
            "statistics": {
                "high_risk": high_count,
                "medium_risk": med_count,
                "low_risk": low_count,
            },
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
    )


@bp.route("/check-geofence-entry", methods=["POST"])
@rate_limit(Config.RATE_LIMIT_DEFAULT_PER_MIN, scope="geofence")
def check_geofence_entry():
    data = request.get_json(silent=True) or {}
    lat, lon, err = parse_lat_lon(data)
    if err or lat is None or lon is None:
        return jsonify({"success": False, "error": err or "Invalid coordinates."}), 400

    user_ref = sanitize_client_id(data.get("user_id") or request.headers.get("X-Client-Id"))
    try:
        current_hour = max(0, min(23, int(data.get("hour", datetime.now().hour))))
    except (ValueError, TypeError):
        current_hour = datetime.now().hour

    analytics = current_app.extensions["analytics_service"]
    gfs = analytics.geofences
    inside: list[dict] = []
    alert_triggered = False
    alert_message = None

    for gf in gfs:
        if analytics.check_point_in_geofence(lat, lon, gf):
            is_active = current_hour in gf.get("active_hours", range(24))
            inside.append(
                {
                    "id": gf["id"],
                    "city": gf["city"],
                    "risk_level": gf["risk_level"],
                    "color": gf["color"],
                    "crime_type_probabilities": gf.get("crime_types", {}),
                    "active_hours": gf.get("active_hours", []),
                    "is_active_now": is_active,
                }
            )
            if gf["risk_level"] == "High Risk" and is_active and _should_trigger_alert(user_ref, gf["id"]):
                alert_triggered = True
                probs = gf.get("crime_types", {})
                top_cat = max(probs.items(), key=lambda kv: kv[1])[0] if probs else "Incident Cluster"
                alert_message = (
                    f"High-density zone alert: entered {gf['city']} monitored perimeter "
                    f"({top_cat}, active {current_hour:02d}:00)."
                )

    inside_ids = {g["id"] for g in inside}
    nearby = []
    for gf in gfs:
        if gf["type"] == "circle" and gf["id"] not in inside_ids:
            dist = haversine_distance(lat, lon, gf["center"]["lat"], gf["center"]["lng"])
            if dist <= 15.0:
                nearby.append(
                    {
                        "id": gf["id"],
                        "risk_level": gf["risk_level"],
                        "distance_km": round(dist, 2),
                        "city": gf["city"],
                    }
                )
    nearby.sort(key=lambda x: x["distance_km"])

    return jsonify(
        {
            "success": True,
            "inside_geofence": len(inside) > 0,
            "alert_triggered": alert_triggered,
            "alert_message": alert_message,
            "geofence_info": inside or None,
            "nearby_geofences": nearby[:5],
            "message": alert_message
            or (f"Inside {len(inside)} monitored geofence(s)." if inside else "Outside active geofence perimeters."),
            "user_location": {"latitude": lat, "longitude": lon},
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
    )
