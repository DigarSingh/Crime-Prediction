"""Primary backend entrypoint for CrimeSafe AI."""

from __future__ import annotations

import atexit
import sys

if sys.stdout and hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if sys.stderr and hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

from app_pkg import create_app
from config import Config

app = create_app()


def _shutdown() -> None:
    pipeline = app.extensions.get("data_pipeline")
    if pipeline:
        pipeline.stop()


atexit.register(_shutdown)

if __name__ == "__main__":
    validation = Config.validate_api_keys()
    for w in validation["warnings"]:
        app.logger.info("Config notice: %s", w)
    for e in validation["errors"]:
        app.logger.error("Config error: %s", e)

    app.logger.info("Starting CrimeSafe AI API v3.0 on http://127.0.0.1:%d (debug=%s)", Config.PORT, Config.FLASK_DEBUG)
    app.run(debug=Config.FLASK_DEBUG, host="0.0.0.0" if Config.IS_PRODUCTION else "127.0.0.1", port=Config.PORT)
