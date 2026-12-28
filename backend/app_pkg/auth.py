"""
Admin authentication & session management.
Zero hardcoded credentials in frontend or backend. Uses Werkzeug scrypt hashing,
opaque CSPRNG session tokens stored SHA-256 hashed in SQLAlchemy, HttpOnly cookie
(SameSite=Lax) + optional Bearer token / X-Admin-Key header for CLI automation.
"""

from __future__ import annotations

import functools
import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from typing import Callable

from flask import Response, g, jsonify, request
from sqlalchemy import delete, select
from werkzeug.security import check_password_hash, generate_password_hash

from app_pkg.db import db_session
from app_pkg.models import AdminSession, AdminUser, AuditLog
from app_pkg.security import get_client_ip
from config import Config

SESSION_COOKIE_NAME = "crimesafe_session"


def _hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def ensure_admin_from_env() -> None:
    """
    Bootstrap or sync the admin user from environment variables ONLY when
    ADMIN_PASSWORD_HASH or ADMIN_PASSWORD is provided. Never invents a hardcoded password.
    """
    pw_hash = Config.ADMIN_PASSWORD_HASH
    if not pw_hash and Config.ADMIN_PASSWORD:
        pw_hash = generate_password_hash(Config.ADMIN_PASSWORD, method="scrypt")
    if not pw_hash:
        return

    with db_session() as session:
        existing = session.execute(
            select(AdminUser).where(AdminUser.username == Config.ADMIN_USERNAME)
        ).scalar_one_or_none()
        if existing is None:
            session.add(
                AdminUser(
                    username=Config.ADMIN_USERNAME,
                    password_hash=pw_hash,
                    role="admin",
                    is_active=True,
                )
            )
        elif Config.ADMIN_PASSWORD_HASH and existing.password_hash != Config.ADMIN_PASSWORD_HASH:
            existing.password_hash = Config.ADMIN_PASSWORD_HASH


def is_auth_configured() -> bool:
    if Config.ADMIN_API_KEY:
        return True
    with db_session() as session:
        user = session.execute(select(AdminUser.id).limit(1)).scalar_one_or_none()
        return user is not None


def verify_admin_credentials(username: str, password: str) -> AdminUser | None:
    if not username or not password:
        return None
    with db_session() as session:
        user = session.execute(
            select(AdminUser).where(AdminUser.username == username, AdminUser.is_active.is_(True))
        ).scalar_one_or_none()
        if user and check_password_hash(user.password_hash, password):
            user.last_login_at = datetime.now(timezone.utc)
            session.expunge(user)
            return user
    return None


def create_admin_session(user_id: int) -> tuple[str, datetime]:
    raw_token = secrets.token_urlsafe(32)
    expires_at = datetime.now(timezone.utc) + timedelta(hours=Config.SESSION_TTL_HOURS)
    with db_session() as session:
        # Prune expired sessions opportunistically
        session.execute(
            delete(AdminSession).where(AdminSession.expires_at < datetime.now(timezone.utc))
        )
        session.add(
            AdminSession(
                user_id=user_id,
                token_hash=_hash_token(raw_token),
                expires_at=expires_at,
                ip_address=get_client_ip(),
            )
        )
    return raw_token, expires_at


def revoke_session_token(raw_token: str | None) -> None:
    if not raw_token:
        return
    with db_session() as session:
        session.execute(delete(AdminSession).where(AdminSession.token_hash == _hash_token(raw_token)))


def extract_request_token() -> str | None:
    cookie_token = request.cookies.get(SESSION_COOKIE_NAME)
    if cookie_token:
        return cookie_token.strip()
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        return auth_header[7:].strip()
    return None


def get_authenticated_admin() -> dict | None:
    # 1. Optional automation API key (exact constant-time comparison; empty key never passes!)
    api_key = request.headers.get("X-Admin-Key", "").strip()
    if api_key and Config.ADMIN_API_KEY:
        if hmac.compare_digest(api_key, Config.ADMIN_API_KEY):
            return {"username": "api-key-admin", "role": "admin", "method": "api_key"}

    # 2. Opaque DB-backed session token (HttpOnly cookie or Bearer)
    raw_token = extract_request_token()
    if not raw_token:
        return None

    now = datetime.now(timezone.utc)
    with db_session() as session:
        row = session.execute(
            select(AdminSession, AdminUser)
            .join(AdminUser, AdminSession.user_id == AdminUser.id)
            .where(AdminSession.token_hash == _hash_token(raw_token))
        ).first()
        if not row:
            return None
        sess_obj, user_obj = row
        exp = sess_obj.expires_at
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        if exp < now or not user_obj.is_active:
            session.delete(sess_obj)
            return None
        return {
            "id": user_obj.id,
            "username": user_obj.username,
            "role": user_obj.role,
            "method": "session",
            "expires_at": exp.isoformat(),
        }


def _cookie_samesite() -> str:
    # Cross-origin HTTPS deploys (Vercel -> Render) require SameSite=None; Secure.
    return "None" if Config.COOKIE_SECURE else "Lax"


def attach_session_cookie(response: Response, raw_token: str, expires_at: datetime) -> Response:
    response.set_cookie(
        SESSION_COOKIE_NAME,
        raw_token,
        expires=expires_at,
        httponly=True,
        secure=Config.COOKIE_SECURE,
        samesite=_cookie_samesite(),
        path="/",
    )
    return response


def clear_session_cookie(response: Response) -> Response:
    response.delete_cookie(
        SESSION_COOKIE_NAME,
        path="/",
        samesite=_cookie_samesite(),
        secure=Config.COOKIE_SECURE,
        httponly=True,
    )
    return response


def record_audit(actor: str, action: str, resource: str = "", details: str = "") -> None:
    try:
        with db_session() as session:
            session.add(
                AuditLog(
                    actor=actor[:100],
                    action=action[:100],
                    resource=resource[:150],
                    details=details[:2000],
                    ip_address=get_client_ip(),
                )
            )
    except Exception:
        pass


def require_admin(fn: Callable) -> Callable:
    """Strictly reject unauthenticated or non-admin requests with 401/403."""

    @functools.wraps(fn)
    def wrapper(*args, **kwargs):
        admin = get_authenticated_admin()
        if admin is None:
            return (
                jsonify(
                    {
                        "success": False,
                        "error": "Authentication required. Please sign in to the Admin Console.",
                    }
                ),
                401,
            )
        if admin.get("role") != "admin":
            return jsonify({"success": False, "error": "Insufficient permissions."}), 403
        g.admin = admin
        return fn(*args, **kwargs)

    return wrapper
