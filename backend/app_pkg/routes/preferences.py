"""User-scoped anonymous saved locations (favorites) routes."""

from __future__ import annotations

from flask import Blueprint, jsonify, request
from sqlalchemy import delete, desc, select

from app_pkg.db import db_session
from app_pkg.models import SavedLocation
from app_pkg.security import parse_lat_lon, sanitize_client_id, sanitize_text

bp = Blueprint("preferences", __name__)


@bp.route("/api/saved-locations", methods=["GET"])
def list_saved_locations():
    client_id = sanitize_client_id(request.headers.get("X-Client-Id") or request.args.get("client_id"))
    with db_session() as session:
        rows = (
            session.execute(
                select(SavedLocation)
                .where(SavedLocation.client_id == client_id)
                .order_by(desc(SavedLocation.created_at))
                .limit(20)
            )
            .scalars()
            .all()
        )
        items = [r.to_dict() for r in rows]
    return jsonify({"success": True, "count": len(items), "locations": items})


@bp.route("/api/saved-locations", methods=["POST"])
def create_saved_location():
    data = request.get_json(silent=True) or {}
    lat, lon, err = parse_lat_lon(data)
    if err or lat is None or lon is None:
        return jsonify({"success": False, "error": err or "Invalid coordinates."}), 400
    label = sanitize_text(data.get("label"), max_len=120)
    if not label:
        return jsonify({"success": False, "error": "Label is required."}), 400
    city = sanitize_text(data.get("city"), max_len=100) or None
    client_id = sanitize_client_id(request.headers.get("X-Client-Id") or data.get("client_id"))

    with db_session() as session:
        item = SavedLocation(client_id=client_id, label=label, latitude=lat, longitude=lon, city=city)
        session.add(item)
        session.flush()
        result = item.to_dict()
    return jsonify({"success": True, "location": result}), 201


@bp.route("/api/saved-locations/<int:loc_id>", methods=["DELETE"])
def delete_saved_location(loc_id: int):
    client_id = sanitize_client_id(request.headers.get("X-Client-Id") or request.args.get("client_id"))
    with db_session() as session:
        res = session.execute(
            delete(SavedLocation).where(SavedLocation.id == loc_id, SavedLocation.client_id == client_id)
        )
        if res.rowcount == 0:
            return jsonify({"success": False, "error": "Saved location not found."}), 404
    return jsonify({"success": True, "deleted_id": loc_id})
