"""Shared pytest fixtures using isolated in-memory SQLite and disabled external HTTP."""

from __future__ import annotations

import os
import sys
import tempfile

import pytest
from werkzeug.security import generate_password_hash

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app_pkg import create_app  # noqa: E402
from app_pkg.db import get_engine  # noqa: E402
from app_pkg.security import reset_rate_limits  # noqa: E402
from config import Config  # noqa: E402

TEST_ADMIN_USER = "testadmin"
TEST_ADMIN_PASS = "TestStr0ng!Pass#2026"
TEST_API_KEY = "unit-test-api-key-999"


@pytest.fixture
def app(monkeypatch):
    monkeypatch.setattr(Config, "ADMIN_USERNAME", TEST_ADMIN_USER)
    monkeypatch.setattr(Config, "ADMIN_PASSWORD", "")
    monkeypatch.setattr(Config, "ADMIN_PASSWORD_HASH", generate_password_hash(TEST_ADMIN_PASS, method="scrypt"))
    monkeypatch.setattr(Config, "ADMIN_API_KEY", TEST_API_KEY)
    monkeypatch.setattr(Config, "ENABLE_EXTERNAL_GEOCODER", False)
    monkeypatch.setattr(Config, "ENABLE_OSRM_ROUTING", False)
    monkeypatch.setattr(Config, "COOKIE_SECURE", False)
    monkeypatch.setattr(Config, "RATE_LIMIT_ENABLED", True)
    reset_rate_limits()

    with tempfile.TemporaryDirectory() as tmpdir:
        db_file = os.path.join(tmpdir, "test.db").replace("\\", "/")
        upload_dir = os.path.join(tmpdir, "uploads")
        os.makedirs(upload_dir, exist_ok=True)
        application = create_app(
            {
                "TESTING": True,
                "DATABASE_URL": f"sqlite:///{db_file}",
                "UPLOAD_FOLDER": upload_dir,
                "START_PIPELINE": False,
                "MAX_CONTENT_LENGTH": 1 * 1024 * 1024,
            }
        )
        yield application
        get_engine().dispose()
        reset_rate_limits()


@pytest.fixture
def client(app):
    return app.test_client()


@pytest.fixture
def auth_client(client):
    resp = client.post("/api/auth/login", json={"username": TEST_ADMIN_USER, "password": TEST_ADMIN_PASS})
    assert resp.status_code == 200
    return client
