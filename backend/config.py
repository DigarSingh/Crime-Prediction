"""
Configuration Management for CrimeSafe AI Platform.
Loads environment variables safely with absolute base paths and production guards.
"""

from __future__ import annotations

import os
import secrets
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")


def _parse_bool(value: str | None, default: bool = False) -> bool:
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _parse_list(value: str | None, default: list[str]) -> list[str]:
    if not value or not value.strip():
        return default
    return [item.strip() for item in value.split(",") if item.strip()]


class Config:
    """Application configuration with safe local defaults and strict production checks."""

    BASE_DIR = BASE_DIR

    # External API keys (optional; core features operate locally without them)
    OPENWEATHER_API_KEY = os.getenv("OPENWEATHER_API_KEY", "").strip()
    EVENTBRITE_API_KEY = os.getenv("EVENTBRITE_API_KEY", "").strip()
    TICKETMASTER_API_KEY = os.getenv("TICKETMASTER_API_KEY", "").strip()
    NEWSAPI_KEY = os.getenv("NEWSAPI_KEY", "").strip()
    GOOGLE_MAPS_API_KEY = os.getenv("GOOGLE_MAPS_API_KEY", "").strip()
    MAPBOX_ACCESS_TOKEN = os.getenv("MAPBOX_ACCESS_TOKEN", "").strip()
    OSRM_BASE_URL = os.getenv("OSRM_BASE_URL", "https://router.project-osrm.org").strip()

    # Firebase (optional push notifications)
    FIREBASE_CREDENTIALS_PATH = os.getenv(
        "FIREBASE_CREDENTIALS_PATH", str(BASE_DIR / "firebase_credentials.json")
    )

    # Database (SQLite locally, PostgreSQL-compatible via DATABASE_URL)
    DEFAULT_SQLITE = f"sqlite:///{(BASE_DIR / 'data' / 'crimesafe.db').as_posix()}"
    DATABASE_URL = os.getenv("DATABASE_URL", "").strip() or DEFAULT_SQLITE
    # Direct (non-pooled) Postgres URL for migrations, advisory locks, and DDL (e.g., Neon).
    DATABASE_URL_UNPOOLED = os.getenv("DATABASE_URL_UNPOOLED", "").strip()

    # Optional Neon platform services (all branch-scoped; never logged or exposed to clients)
    NEON_BRANCH = os.getenv("NEON_BRANCH", "").strip()
    NEON_BRANCH_ID = os.getenv("NEON_BRANCH_ID", "").strip()
    NEON_FUNCTION_HOST_SUFFIX = os.getenv("NEON_FUNCTION_HOST_SUFFIX", "").strip()
    NEON_AUTH_BASE_URL = os.getenv("NEON_AUTH_BASE_URL", "").strip()
    NEON_AUTH_JWKS_URL = os.getenv("NEON_AUTH_JWKS_URL", "").strip()
    NEON_AI_GATEWAY_BASE_URL = os.getenv("NEON_AI_GATEWAY_BASE_URL", "").strip()
    NEON_AI_GATEWAY_TOKEN = os.getenv("NEON_AI_GATEWAY_TOKEN", "").strip()
    NEON_REALTIME_URL = os.getenv("NEON_REALTIME_URL", "").strip()
    NEON_REALTIME_SECRET = os.getenv("NEON_REALTIME_SECRET", "").strip()

    # Flask / Server settings
    FLASK_ENV = os.getenv("FLASK_ENV", "development").strip().lower()
    IS_PRODUCTION = FLASK_ENV == "production"
    FLASK_DEBUG = _parse_bool(os.getenv("FLASK_DEBUG", os.getenv("DEBUG")), default=False)
    PORT = int(os.getenv("PORT", "5000"))

    _raw_secret = os.getenv("SECRET_KEY", "").strip()
    SECRET_KEY_IS_EPHEMERAL = (
        not _raw_secret or "change" in _raw_secret.lower() or "your_secret" in _raw_secret.lower()
    )
    SECRET_KEY = secrets.token_hex(32) if SECRET_KEY_IS_EPHEMERAL else _raw_secret

    # Admin Authentication (server-side only; zero hardcoded client secrets)
    ADMIN_USERNAME = os.getenv("ADMIN_USERNAME", "admin").strip()
    ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "").strip()
    ADMIN_PASSWORD_HASH = os.getenv("ADMIN_PASSWORD_HASH", "").strip()
    ADMIN_API_KEY = os.getenv("ADMIN_API_KEY", "").strip()
    SESSION_TTL_HOURS = int(os.getenv("SESSION_TTL_HOURS", "12"))
    COOKIE_SECURE = _parse_bool(os.getenv("COOKIE_SECURE"), default=IS_PRODUCTION)

    # CORS (explicit origin allowlist)
    CORS_ORIGINS = _parse_list(
        os.getenv("CORS_ORIGINS"),
        [
            "http://localhost:3000",
            "http://127.0.0.1:3000",
            "http://localhost:3001",
            "http://127.0.0.1:3001",
            "http://localhost:8080",
            "http://127.0.0.1:8080",
        ],
    )

    # Rate Limiting
    RATE_LIMIT_ENABLED = _parse_bool(os.getenv("RATE_LIMIT_ENABLED"), default=True)
    RATE_LIMIT_DEFAULT_PER_MIN = int(os.getenv("RATE_LIMIT_DEFAULT_PER_MIN", "120"))
    RATE_LIMIT_PREDICT_PER_MIN = int(os.getenv("RATE_LIMIT_PREDICT_PER_MIN", "60"))
    RATE_LIMIT_AUTH_PER_MIN = int(os.getenv("RATE_LIMIT_AUTH_PER_MIN", "10"))
    RATE_LIMIT_UPLOAD_PER_MIN = int(os.getenv("RATE_LIMIT_UPLOAD_PER_MIN", "10"))
    RATE_LIMIT_SOS_PER_MIN = int(os.getenv("RATE_LIMIT_SOS_PER_MIN", "20"))

    # Optional cloud artifact fetch for deployments without gitignored .pkl on disk
    ENSEMBLE_MODEL_URL = os.getenv("ENSEMBLE_MODEL_URL", "").strip()
    ENSEMBLE_MODEL_SHA256 = os.getenv("ENSEMBLE_MODEL_SHA256", "").strip().lower()

    # Data pipeline & update intervals (seconds)
    ENABLE_DATA_PIPELINE = _parse_bool(os.getenv("ENABLE_DATA_PIPELINE"), default=True)
    ENABLE_EXTERNAL_GEOCODER = _parse_bool(os.getenv("ENABLE_EXTERNAL_GEOCODER"), default=True)
    ENABLE_OSRM_ROUTING = _parse_bool(os.getenv("ENABLE_OSRM_ROUTING"), default=True)
    WEATHER_UPDATE_INTERVAL = int(os.getenv("WEATHER_UPDATE_INTERVAL", "1800"))
    EVENT_UPDATE_INTERVAL = int(os.getenv("EVENT_UPDATE_INTERVAL", "3600"))
    NEWS_UPDATE_INTERVAL = int(os.getenv("NEWS_UPDATE_INTERVAL", "7200"))
    HOTSPOT_UPDATE_INTERVAL = int(os.getenv("HOTSPOT_UPDATE_INTERVAL", "900"))

    # Geofencing
    GEOFENCE_CHECK_RADIUS = float(os.getenv("GEOFENCE_CHECK_RADIUS", "10"))
    ALERT_THROTTLE_SECONDS = int(os.getenv("ALERT_THROTTLE_SECONDS", "300"))

    # ML & Data Paths
    DATASET_PATH = os.getenv(
        "DATASET_PATH", str(BASE_DIR / "processed_crime_data_india.csv")
    )
    RAW_DATASET_PATH = os.getenv(
        "RAW_DATASET_PATH", str(BASE_DIR / "crime_dataset_india.csv")
    )
    MODEL_PATH = os.getenv(
        "MODEL_PATH", str(BASE_DIR / "models" / "crime_prediction_model_india.pkl")
    )
    METRICS_PATH = os.getenv(
        "METRICS_PATH", str(BASE_DIR / "models" / "model_metrics.json")
    )
    UPLOAD_FOLDER = os.getenv("UPLOAD_FOLDER", str(BASE_DIR / "uploads"))
    MAX_UPLOAD_BYTES = int(os.getenv("MAX_UPLOAD_BYTES", str(10 * 1024 * 1024)))

    # Logging
    LOG_LEVEL = os.getenv("LOG_LEVEL", "INFO").upper()
    LOG_FILE = os.getenv("LOG_FILE", str(BASE_DIR / "logs" / "crime_prediction.log"))

    # External endpoints
    OPENWEATHER_BASE_URL = "https://api.openweathermap.org/data/2.5"
    EVENTBRITE_BASE_URL = "https://www.eventbriteapi.com/v3"
    TICKETMASTER_BASE_URL = "https://app.ticketmaster.com/discovery/v2"
    NEWSAPI_BASE_URL = "https://newsapi.org/v2"
    GOOGLE_MAPS_BASE_URL = "https://maps.googleapis.com/maps/api"
    MAPBOX_BASE_URL = "https://api.mapbox.com"

    @classmethod
    def ensure_directories(cls) -> None:
        (cls.BASE_DIR / "logs").mkdir(parents=True, exist_ok=True)
        (cls.BASE_DIR / "models").mkdir(parents=True, exist_ok=True)
        (cls.BASE_DIR / "data").mkdir(parents=True, exist_ok=True)
        Path(cls.UPLOAD_FOLDER).mkdir(parents=True, exist_ok=True)

    @classmethod
    def validate_api_keys(cls) -> dict[str, list[str]]:
        warnings: list[str] = []
        errors: list[str] = []

        if cls.SECRET_KEY_IS_EPHEMERAL:
            msg = "SECRET_KEY not set or using placeholder; generated ephemeral runtime key."
            if cls.IS_PRODUCTION:
                errors.append("SECRET_KEY must be set to a strong random value in production.")
            else:
                warnings.append(msg)

        if not cls.OPENWEATHER_API_KEY:
            warnings.append("OpenWeather API key not configured - weather context disabled.")
        if not cls.NEWSAPI_KEY:
            warnings.append("NewsAPI key not configured - news trends disabled.")
        if not cls.GOOGLE_MAPS_API_KEY and not cls.MAPBOX_ACCESS_TOKEN:
            warnings.append("Paid maps API not configured - using OSRM/local geodesic route scoring.")
        if not cls.EVENTBRITE_API_KEY and not cls.TICKETMASTER_API_KEY:
            warnings.append("Event APIs not configured - live event data disabled.")
        if not os.path.exists(cls.FIREBASE_CREDENTIALS_PATH):
            warnings.append("Firebase credentials not found - push notifications disabled.")
        if not (cls.ADMIN_PASSWORD_HASH or cls.ADMIN_PASSWORD or cls.ADMIN_API_KEY):
            warnings.append(
                "No ADMIN_PASSWORD / ADMIN_PASSWORD_HASH / ADMIN_API_KEY configured; admin login will be locked until configured."
            )

        return {"errors": errors, "warnings": warnings}

    @classmethod
    def get_api_status(cls) -> dict[str, bool]:
        return {
            "weather": bool(cls.OPENWEATHER_API_KEY),
            "news": bool(cls.NEWSAPI_KEY),
            "events": bool(cls.EVENTBRITE_API_KEY or cls.TICKETMASTER_API_KEY),
            "maps": bool(cls.GOOGLE_MAPS_API_KEY or cls.MAPBOX_ACCESS_TOKEN or cls.ENABLE_OSRM_ROUTING),
            "notifications": os.path.exists(cls.FIREBASE_CREDENTIALS_PATH),
        }

    @classmethod
    def get_neon_status(cls) -> dict[str, bool | str | None]:
        return {
            "branch": cls.NEON_BRANCH or None,
            "postgres_pooled": "-pooler" in cls.DATABASE_URL,
            "postgres_direct": bool(cls.DATABASE_URL_UNPOOLED),
            "auth": bool(cls.NEON_AUTH_BASE_URL and cls.NEON_AUTH_JWKS_URL),
            "ai_gateway": bool(cls.NEON_AI_GATEWAY_BASE_URL and cls.NEON_AI_GATEWAY_TOKEN),
            "realtime": bool(cls.NEON_REALTIME_URL and cls.NEON_REALTIME_SECRET),
            "functions": bool(cls.NEON_BRANCH_ID and cls.NEON_FUNCTION_HOST_SUFFIX),
        }


Config.ensure_directories()
