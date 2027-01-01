"""
Authenticated Admin Console routes:
- Server-verified scrypt login / HttpOnly session cookie / Bearer token / logout
- Strict @require_admin on every privileged action (zero header-omission bypass!)
- Validated CSV upload with DB tracking & audit logging
- Incident report moderation & SOS status updates
- Audit log inspection
"""

from __future__ import annotations

import os
import uuid
from datetime import datetime, timedelta, timezone

import pandas as pd
from flask import Blueprint, current_app, g, jsonify, request
from sqlalchemy import desc, func, select
from werkzeug.utils import secure_filename

from app_pkg.auth import (
    attach_session_cookie,
    clear_session_cookie,
    create_admin_session,
    extract_request_token,
    get_authenticated_admin,
    is_auth_configured,
    record_audit,
    require_admin,
    revoke_session_token,
    verify_admin_credentials,
)
from app_pkg.db import db_session
from app_pkg.models import AuditLog, IncidentReport, PredictionHistory, SafetyDigest, SosAlert, UploadedDataset
from app_pkg.security import (
    ALLOWED_REPORT_STATUSES,
    ALLOWED_SOS_STATUSES,
    rate_limit,
    sanitize_text,
)
from config import Config
from geospatial_pipeline import haversine_distance

bp = Blueprint("admin", __name__)

ALLOWED_EXTENSIONS = {"csv"}
RECOMMENDED_COLUMNS = {"City", "Crime Description"}


def _allowed_file(filename: str) -> bool:
    return "." in filename and filename.rsplit(".", 1)[1].lower() in ALLOWED_EXTENSIONS


@bp.route("/api/auth/status", methods=["GET"])
def auth_status():
    admin = get_authenticated_admin()
    return jsonify(
        {
            "success": True,
            "configured": is_auth_configured(),
            "authenticated": admin is not None,
            "user": {"username": admin["username"], "role": admin["role"]} if admin else None,
        }
    )


@bp.route("/api/auth/login", methods=["POST"])
@rate_limit(Config.RATE_LIMIT_AUTH_PER_MIN, scope="auth-login")
def login():
    if not is_auth_configured():
        return (
            jsonify(
                {
                    "success": False,
                    "error": (
                        "Admin authentication is not configured on the server. "
                        "Set ADMIN_PASSWORD (or ADMIN_PASSWORD_HASH) in backend/.env and restart."
                    ),
                }
            ),
            503,
        )

    data = request.get_json(silent=True) or {}
    username = sanitize_text(data.get("username") or Config.ADMIN_USERNAME, max_len=80)
    password = str(data.get("password") or "")

    user = verify_admin_credentials(username, password)
    if not user:
        record_audit(username or "unknown", "LOGIN_FAILED", "admin_auth", "Invalid credentials")
        return jsonify({"success": False, "error": "Invalid username or password."}), 401

    raw_token, expires_at = create_admin_session(user.id)
    record_audit(user.username, "LOGIN_SUCCESS", "admin_auth", "Session created")

    resp = jsonify(
        {
            "success": True,
            "user": {"username": user.username, "role": user.role},
            "expires_at": expires_at.isoformat(),
            # Also returned for cross-origin browsers (e.g. Brave Shields) that block 3rd-party cookies.
            "token": raw_token,
        }
    )
    return attach_session_cookie(resp, raw_token, expires_at)


@bp.route("/api/auth/logout", methods=["POST"])
def logout():
    admin = get_authenticated_admin()
    revoke_session_token(extract_request_token())
    if admin:
        record_audit(admin["username"], "LOGOUT", "admin_auth", "Session revoked")
    resp = jsonify({"success": True, "message": "Signed out."})
    return clear_session_cookie(resp)


@bp.route("/api/auth/me", methods=["GET"])
@require_admin
def auth_me():
    return jsonify(
        {
            "success": True,
            "user": {"username": g.admin["username"], "role": g.admin["role"]},
            "method": g.admin.get("method"),
        }
    )


def _suggest_triage(incident_type: str, description: str) -> dict[str, str]:
    """Deterministic keyword-based triage suggestion (fallback when AI Gateway is locked)."""
    text = f"{incident_type} {description}".lower()
    if any(k in text for k in ("gun", "knife", "weapon", "stab", "attack", "kidnap", "murder", "blood", "fire")):
        sev = "CRITICAL"
    elif any(k in text for k in ("assault", "robbery", "snatch", "harass", "threat", "follow", "stalk", "break-in")):
        sev = "HIGH"
    elif any(k in text for k in ("pothole", "streetlight", "dark", "water", "traffic", "broken", "hazard")):
        sev = "LOW"
    else:
        sev = "MEDIUM"

    suggested_type = incident_type or "Other"
    keyword_map = [
        (("cyber", "phish", "otp", "upi", "scam", "fraud"), "Cybercrime / Fraud"),
        (("robbery", "mug", "loot", "snatch"), "Robbery"),
        (("theft", "stole", "stolen", "pickpocket"), "Theft"),
        (("assault", "beat", "fight", "hit"), "Assault"),
        (("harass", "stalk", "eve-teas", "catcall"), "Harassment"),
        (("pothole", "light", "road", "hazard", "wire"), "Road Hazard"),
        (("burglar", "break-in", "lock broken"), "Burglary"),
        (("vandal", "graffiti", "damage"), "Vandalism"),
    ]
    for kws, label in keyword_map:
        if any(k in text for k in kws):
            suggested_type = label
            break

    return {"suggested_type": suggested_type, "suggested_severity": sev, "source": "rule_based"}


def _annotate_reports(reports: list[dict]) -> list[dict]:
    """Attach duplicate-report hints (<=1.5 km, same type, <=24h) and rule-based triage."""
    parsed_ts: list[datetime | None] = []
    for r in reports:
        raw = r.get("timestamp")
        try:
            dt = datetime.fromisoformat(str(raw).replace("Z", "+00:00")) if raw else None
        except ValueError:
            dt = None
        parsed_ts.append(dt)

    for i, r in enumerate(reports):
        dups: list[int] = []
        for j, other in enumerate(reports):
            if i == j or other["incident_type"] != r["incident_type"]:
                continue
            dt_i, dt_j = parsed_ts[i], parsed_ts[j]
            if dt_i and dt_j and abs((dt_i - dt_j).total_seconds()) > 86400:
                continue
            dist = haversine_distance(r["latitude"], r["longitude"], other["latitude"], other["longitude"])
            if dist <= 1.5:
                dups.append(int(other["id"]))
        r["possible_duplicate_of"] = dups[:5]
        r["triage_suggestion"] = _suggest_triage(r["incident_type"], r.get("description") or "")
    return reports


@bp.route("/api/admin/overview", methods=["GET"])
@require_admin
def admin_overview():
    with db_session() as session:
        reports = _annotate_reports(
            [
                r.to_dict()
                for r in session.execute(select(IncidentReport).order_by(desc(IncidentReport.created_at)).limit(50))
                .scalars()
                .all()
            ]
        )
        sos_list = [
            s.to_dict()
            for s in session.execute(select(SosAlert).order_by(desc(SosAlert.created_at)).limit(50))
            .scalars()
            .all()
        ]
        uploads = [
            u.to_dict()
            for u in session.execute(select(UploadedDataset).order_by(desc(UploadedDataset.created_at)).limit(25))
            .scalars()
            .all()
        ]
        audits = [
            a.to_dict()
            for a in session.execute(select(AuditLog).order_by(desc(AuditLog.created_at)).limit(40))
            .scalars()
            .all()
        ]
        total_preds = session.execute(select(func.count(PredictionHistory.id))).scalar_one()
        by_status = dict(session.execute(
            select(IncidentReport.status, func.count()).group_by(IncidentReport.status)
        ).all())
        active = session.scalar(select(func.count()).select_from(SosAlert).where(SosAlert.status == "ACTIVE"))
        upload_total = session.scalar(select(func.count()).select_from(UploadedDataset))
        now = datetime.now(timezone.utc)
        trend = [session.scalar(select(func.count()).select_from(IncidentReport).where(
            IncidentReport.created_at >= now - timedelta(days=days + 7),
            IncidentReport.created_at < now - timedelta(days=days),
        )) for days in (0, 7)]
        missing_city = session.scalar(select(func.count()).select_from(IncidentReport).where(
            func.trim(func.coalesce(IncidentReport.city, "")) == ""
        ))
        overdue = session.scalar(select(func.count()).select_from(IncidentReport).where(
            IncidentReport.status == "PENDING", IncidentReport.created_at < now - timedelta(hours=24)
        ))

    return jsonify(
        {
            "success": True,
            "counts": {
                "total_predictions": int(total_preds),
                "total_reports": sum(by_status.values()),
                "pending_reports": by_status.get("PENDING", 0),
                "verified": by_status.get("VERIFIED", 0),
                "dismissed": by_status.get("DISMISSED", 0),
                "active_sos": active,
                "uploads": upload_total,
                "weekly": trend,
                "missing_city": missing_city,
                "overdue": overdue,
            },
            "reports": reports,
            "sos_alerts": sos_list,
            "uploads": uploads,
            "audit_logs": audits,
        }
    )


@bp.route("/api/admin/reports/<int:report_id>", methods=["PATCH"])
@require_admin
def moderate_report(report_id: int):
    data = request.get_json(silent=True) or {}
    new_status = sanitize_text(data.get("status"), max_len=20).upper()
    if new_status not in ALLOWED_REPORT_STATUSES:
        return jsonify({"success": False, "error": f"Status must be one of {sorted(ALLOWED_REPORT_STATUSES)}."}), 400

    with db_session() as session:
        report = session.get(IncidentReport, report_id)
        if not report:
            return jsonify({"success": False, "error": "Incident report not found."}), 404
        report.status = new_status
        report.verified = new_status == "VERIFIED"
        report.reviewed_at = datetime.now(timezone.utc)
        report.reviewed_by = g.admin["username"]
        session.flush()
        payload = report.to_dict()

    record_audit(g.admin["username"], "REPORT_MODERATED", f"report:{report_id}", f"status={new_status}")
    return jsonify({"success": True, "report": payload})


@bp.route("/api/admin/sos/<int:sos_id>", methods=["PATCH"])
@require_admin
def update_sos_status(sos_id: int):
    data = request.get_json(silent=True) or {}
    new_status = sanitize_text(data.get("status"), max_len=20).upper()
    if new_status not in ALLOWED_SOS_STATUSES:
        return jsonify({"success": False, "error": f"Status must be one of {sorted(ALLOWED_SOS_STATUSES)}."}), 400

    with db_session() as session:
        sos = session.get(SosAlert, sos_id)
        if not sos:
            return jsonify({"success": False, "error": "SOS alert not found."}), 404
        sos.status = new_status
        if new_status == "RESOLVED":
            sos.resolved_at = datetime.now(timezone.utc)
            sos.resolved_by = g.admin["username"]
        session.flush()
        payload = sos.to_dict()

    record_audit(g.admin["username"], "SOS_UPDATED", f"sos:{sos_id}", f"status={new_status}")
    return jsonify({"success": True, "sos": payload})


@bp.route("/upload", methods=["POST"])
@bp.route("/api/upload", methods=["POST"])
@require_admin
@rate_limit(Config.RATE_LIMIT_UPLOAD_PER_MIN, scope="upload")
def upload_dataset():
    if "file" not in request.files:
        return jsonify({"success": False, "error": "No file part in request."}), 400

    file = request.files["file"]
    if not file or not file.filename:
        return jsonify({"success": False, "error": "No file selected for upload."}), 400

    original_name = os.path.basename(file.filename)
    if not _allowed_file(original_name):
        return jsonify({"success": False, "error": "Invalid file type. Only .csv files are permitted."}), 400

    safe_name = secure_filename(original_name) or "dataset.csv"
    timestamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    save_name = f"dataset_{timestamp}_{safe_name}"
    upload_dir = current_app.config["UPLOAD_FOLDER"]
    save_path = os.path.join(upload_dir, save_name)

    # Confirm resolved destination remains strictly inside UPLOAD_FOLDER
    if os.path.commonpath([os.path.abspath(upload_dir), os.path.abspath(save_path)]) != os.path.abspath(upload_dir):
        return jsonify({"success": False, "error": "Invalid upload filename."}), 400

    file.save(save_path)
    size_bytes = os.path.getsize(save_path)

    try:
        df_full = pd.read_csv(save_path, encoding="utf-8")
        if df_full.empty:
            raise ValueError("CSV contains no data rows.")
        cols = [str(c).strip() for c in df_full.columns]
        row_count = int(len(df_full))
        cities_found = (
            [str(c) for c in df_full["City"].dropna().unique().tolist()] if "City" in df_full.columns else []
        )
        missing_recommended = sorted(RECOMMENDED_COLUMNS - set(cols))
    except Exception as parse_err:
        if os.path.exists(save_path):
            os.remove(save_path)
        return jsonify({"success": False, "error": f"Invalid CSV formatting: {parse_err}"}), 400

    validation_status = "VALIDATED" if not missing_recommended else "VALIDATED_PARTIAL_SCHEMA"
    with db_session() as session:
        rec = UploadedDataset(
            filename=save_name,
            original_name=safe_name,
            rows_detected=row_count,
            columns=cols,
            cities_detected=len(cities_found),
            size_bytes=size_bytes,
            uploaded_by=g.admin["username"],
            validation_status=validation_status,
        )
        session.add(rec)
        session.flush()
        rec_dict = rec.to_dict()

    record_audit(
        g.admin["username"],
        "DATASET_UPLOADED",
        f"upload:{rec_dict['id']}",
        f"file={save_name} rows={row_count} bytes={size_bytes}",
    )

    return jsonify(
        {
            "success": True,
            "message": f'Dataset "{safe_name}" uploaded and validated ({row_count:,} records).',
            "filename": save_name,
            "rows_detected": row_count,
            "columns": cols,
            "cities_detected": len(cities_found),
            "sample_cities": cities_found[:6],
            "missing_recommended_columns": missing_recommended,
            "validation_status": validation_status,
            "upload_timestamp": rec_dict["created_at"],
        }
    )


@bp.route("/api/admin/audit-logs", methods=["GET"])
@require_admin
def get_audit_logs():
    limit = min(200, max(1, request.args.get("limit", default=50, type=int)))
    with db_session() as session:
        rows = [
            a.to_dict()
            for a in session.execute(select(AuditLog).order_by(desc(AuditLog.created_at)).limit(limit))
            .scalars()
            .all()
        ]
    return jsonify({"success": True, "count": len(rows), "audit_logs": rows})


@bp.route("/api/admin/digests", methods=["GET"])
@require_admin
def list_admin_digests():
    limit = min(24, max(1, request.args.get("limit", default=10, type=int)))
    with db_session() as session:
        rows = [
            d.to_dict()
            for d in session.execute(select(SafetyDigest).order_by(desc(SafetyDigest.scheduled_at)).limit(limit))
            .scalars()
            .all()
        ]
    return jsonify({"success": True, "count": len(rows), "digests": rows})


@bp.route("/api/admin/digests/run", methods=["POST"])
@require_admin
def run_admin_digest():
    """Generate and persist a real aggregated safety snapshot on demand."""
    now = datetime.now(timezone.utc)
    inv_id = f"manual-{now.strftime('%Y%m%dT%H%M%SZ')}-{uuid.uuid4().hex[:8]}"
    with db_session() as session:
        total_reports = int(session.execute(select(func.count(IncidentReport.id))).scalar_one())
        pending_reports = int(
            session.execute(select(func.count(IncidentReport.id)).where(IncidentReport.status == "PENDING")).scalar_one()
        )
        verified_reports = int(
            session.execute(select(func.count(IncidentReport.id)).where(IncidentReport.status == "VERIFIED")).scalar_one()
        )
        active_sos = int(
            session.execute(select(func.count(SosAlert.id)).where(SosAlert.status == "ACTIVE")).scalar_one()
        )
        predictions_count = int(session.execute(select(func.count(PredictionHistory.id))).scalar_one())
        summary = {
            "trigger_name": "admin-manual-snapshot",
            "triggered_by": g.admin["username"],
            "generated_at": now.isoformat(),
            "reports_breakdown": {
                "total": total_reports,
                "pending": pending_reports,
                "verified": verified_reports,
            },
        }
        digest = SafetyDigest(
            invocation_id=inv_id,
            scheduled_at=now,
            total_reports=total_reports,
            pending_reports=pending_reports,
            verified_reports=verified_reports,
            active_sos=active_sos,
            predictions_count=predictions_count,
            summary_json=summary,
        )
        session.add(digest)
        session.flush()
        payload = digest.to_dict()

    record_audit(
        g.admin["username"],
        "WEEKLY_DIGEST_GENERATED",
        f"digest:{payload['id']}",
        f"reports={payload['total_reports']} pending={payload['pending_reports']} sos={payload['active_sos']}",
    )
    return jsonify({"success": True, "digest": payload}), 201
