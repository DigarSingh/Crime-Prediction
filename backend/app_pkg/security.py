"""
Security utilities: sliding-window rate limiting, input validation,
CSV formula-injection neutralization, and safe response headers.
"""

from __future__ import annotations

import functools
import math
import re
import threading
import time
from collections import defaultdict, deque
from typing import Any, Callable

from flask import Response, jsonify, request

from config import Config

_RATE_BUCKETS: dict[str, deque[float]] = defaultdict(deque)
_RATE_LOCK = threading.Lock()

CONTROL_CHARS_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
ALLOWED_SEVERITIES = {"LOW", "MEDIUM", "HIGH", "CRITICAL"}
ALLOWED_REPORT_STATUSES = {"PENDING", "VERIFIED", "DISMISSED"}
ALLOWED_SOS_STATUSES = {"ACTIVE", "ACKNOWLEDGED", "RESOLVED"}
ALLOWED_INCIDENT_TYPES = {
    "Theft",
    "Burglary",
    "Assault",
    "Robbery",
    "Harassment",
    "Vandalism",
    "Suspicious Activity",
    "Cybercrime / Fraud",
    "Road Hazard",
    "Other",
}


def reset_rate_limits() -> None:
    """Clear in-memory rate limit buckets (used by tests)."""
    with _RATE_LOCK:
        _RATE_BUCKETS.clear()


def get_client_ip() -> str:
    fwd = request.headers.get("X-Forwarded-For", "")
    if fwd:
        return fwd.split(",")[0].strip()[:64]
    return (request.remote_addr or "unknown")[:64]


def rate_limit(limit_per_min: int, scope: str = "default") -> Callable:
    """Simple thread-safe sliding-window per-IP rate limiter."""

    def decorator(fn: Callable) -> Callable:
        @functools.wraps(fn)
        def wrapper(*args, **kwargs):
            if not Config.RATE_LIMIT_ENABLED:
                return fn(*args, **kwargs)
            now = time.monotonic()
            window = 60.0
            key = f"{scope}:{get_client_ip()}"
            with _RATE_LOCK:
                dq = _RATE_BUCKETS[key]
                cutoff = now - window
                while dq and dq[0] < cutoff:
                    dq.popleft()
                if len(dq) >= limit_per_min:
                    retry_after = max(1, int(window - (now - dq[0])))
                    resp = jsonify(
                        {
                            "success": False,
                            "error": f"Rate limit exceeded ({limit_per_min} requests/minute). Please retry shortly.",
                        }
                    )
                    resp.status_code = 429
                    resp.headers["Retry-After"] = str(retry_after)
                    return resp
                dq.append(now)
            return fn(*args, **kwargs)

        return wrapper

    return decorator


def sanitize_text(value: Any, max_len: int = 500) -> str:
    """Strip control characters, trim whitespace, and bound length."""
    if value is None:
        return ""
    text = str(value)
    text = CONTROL_CHARS_RE.sub("", text).strip()
    return text[:max_len]


def sanitize_csv_cell(value: Any) -> str:
    """Neutralize spreadsheet formula injection (CWE-1236) on CSV exports."""
    if value is None:
        return ""
    text = str(value)
    if text and text[0] in ("=", "+", "-", "@", "\t", "\r"):
        return f"'{text}"
    return text


def parse_lat_lon(data: dict[str, Any]) -> tuple[float | None, float | None, str | None]:
    """Validate latitude/longitude from JSON body, rejecting NaN/Inf/out-of-range."""
    if "latitude" not in data or "longitude" not in data:
        return None, None, "Missing required fields: latitude and longitude."
    try:
        lat = float(data["latitude"])
        lon = float(data["longitude"])
    except (ValueError, TypeError):
        return None, None, "Latitude and longitude must be valid numerical values."
    if not (math.isfinite(lat) and math.isfinite(lon)):
        return None, None, "Latitude and longitude must be finite numbers."
    if not (-90.0 <= lat <= 90.0):
        return None, None, f"Latitude {lat} is out of valid range [-90, 90]."
    if not (-180.0 <= lon <= 180.0):
        return None, None, f"Longitude {lon} is out of valid range [-180, 180]."
    return lat, lon, None


def apply_security_headers(response: Response) -> Response:
    """Attach standard HTTP security headers to all API responses."""
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=(self)")
    if Config.IS_PRODUCTION:
        response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    if request.path.startswith("/api/auth") or request.path.startswith("/api/admin"):
        response.headers["Cache-Control"] = "no-store"
    return response


def sanitize_client_id(raw: Any) -> str:
    """Restrict anonymous client IDs to safe alphanumeric/hyphen/underscore strings."""
    if not raw:
        return "public"
    cleaned = re.sub(r"[^a-zA-Z0-9_-]", "", str(raw))[:64]
    return cleaned or "public"
