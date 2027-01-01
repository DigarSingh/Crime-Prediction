"""Opt-in journey sharing. Separate write and read capabilities travel in POST bodies."""
import hashlib
import secrets
import time

from flask import Blueprint, jsonify, request
from sqlalchemy import delete, select, update

from app_pkg.db import db_session
from app_pkg.models import Journey
from app_pkg.security import parse_lat_lon, rate_limit

bp = Blueprint("journeys", __name__, url_prefix="/api/journeys")


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


@bp.after_request
def private(response):
    response.headers["Cache-Control"] = "no-store"
    return response


def purge(session, now):
    session.execute(delete(Journey).where(Journey.expires <= now))
    session.execute(update(Journey).where(
        Journey.updated < now - 120, Journey.latitude.is_not(None)
    ).values(latitude=None, longitude=None))


@bp.cli.command("purge")
def purge_command():
    """Run cleanup manually when the background pipeline is disabled."""
    purge_expired()


def purge_expired():
    with db_session() as session:
        purge(session, int(time.time()))


@bp.post("/start")
@rate_limit(6, scope="journey-create")
def start():
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or data.get("minutes") not in (5, 10, 15, 30):
        return jsonify(error="Choose a check-in interval."), 400
    now = int(time.time())
    interval = int(data["minutes"]) * 60
    owner, viewer = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
    with db_session() as session:
        purge(session, now)
        session.add(Journey(owner=digest(owner), viewer=digest(viewer), interval=interval,
                            expires=now + 7200, due=now + interval))
    return jsonify(owner=owner, viewer=viewer, due=now + interval, expires=now + 7200), 201


@bp.post("/<action>")
@rate_limit(100, scope="journey-access")
def access(action):
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or not isinstance(data.get("token"), str) or len(data["token"]) != 43:
        return jsonify(error="Invalid link."), 400
    now = int(time.time())
    key = Journey.viewer if action == "view" else Journey.owner
    with db_session() as session:
        purge(session, now)
        trip = session.scalar(select(Journey).where(key == digest(data["token"])).with_for_update())
        if not trip or (trip.status != "active" and action != "view"):
            return jsonify(error="Journey ended or link unavailable."), 410
        if action == "fix":
            lat, lon, err = parse_lat_lon(data)
            if err:
                return jsonify(error=err), 400
            trip.latitude, trip.longitude, trip.updated = round(lat, 4), round(lon, 4), now
        elif action == "check":
            trip.due = now + trip.interval
        elif action == "prompt":
            trip.due = min(trip.due, now + 60)
        elif action in ("arrived", "stop"):
            trip.status = action
            trip.latitude = trip.longitude = None
            trip.expires = now + 300
        elif action != "view":
            return jsonify(error="Unknown action."), 404
        status = trip.status
        if status == "active" and now > trip.due + 60:
            status = "missed"
        return jsonify(status=status, latitude=trip.latitude, longitude=trip.longitude,
                       updated=trip.updated, due=trip.due, expires=trip.expires, now=now)
