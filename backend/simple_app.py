"""
Backwards-compatibility shim so legacy scripts (`python simple_app.py`, `start.bat`)
seamlessly boot the modular v3.0 Flask application factory.
"""

from __future__ import annotations

import sys

if sys.stdout and hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if sys.stderr and hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

from app import app, create_app
from config import Config

__all__ = ["app", "create_app"]

if __name__ == "__main__":
    app.run(debug=Config.FLASK_DEBUG, host="0.0.0.0" if Config.IS_PRODUCTION else "127.0.0.1", port=Config.PORT)
