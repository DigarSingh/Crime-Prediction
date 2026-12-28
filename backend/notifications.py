"""
Optional Firebase Cloud Messaging notification service.
Degrades gracefully to a silent no-op when firebase-admin or credentials are absent.
"""

from __future__ import annotations

import json
import logging
from typing import Any

from config import Config

logger = logging.getLogger(__name__)

try:
    import firebase_admin
    from firebase_admin import credentials, messaging

    FIREBASE_AVAILABLE = True
except ImportError:
    FIREBASE_AVAILABLE = False


class FirebaseNotificationService:
    def __init__(self) -> None:
        self.initialized = False
        if not FIREBASE_AVAILABLE:
            logger.info("firebase-admin not installed; push notifications disabled.")
            return
        try:
            try:
                firebase_admin.get_app()
                self.initialized = True
            except ValueError:
                import os

                if Config.FIREBASE_CREDENTIALS_PATH and os.path.exists(Config.FIREBASE_CREDENTIALS_PATH):
                    cred = credentials.Certificate(Config.FIREBASE_CREDENTIALS_PATH)
                    firebase_admin.initialize_app(cred)
                    self.initialized = True
        except Exception as exc:
            logger.warning("Firebase initialization skipped: %s", exc)
            self.initialized = False

    def send_sos_alert(self, sos_data: dict[str, Any], responder_tokens: list[str]) -> int:
        if not self.initialized or not responder_tokens:
            return 0
        sent = 0
        for token in responder_tokens:
            try:
                message = messaging.Message(
                    notification=messaging.Notification(
                        title="EMERGENCY SOS",
                        body=f"Emergency alert at ({sos_data['latitude']:.4f}, {sos_data['longitude']:.4f})",
                    ),
                    data={
                        "type": "sos_alert",
                        "latitude": str(sos_data["latitude"]),
                        "longitude": str(sos_data["longitude"]),
                        "timestamp": str(sos_data.get("timestamp", "")),
                    },
                    token=token,
                )
                messaging.send(message)
                sent += 1
            except Exception as exc:
                logger.warning("Failed sending SOS push notification: %s", exc)
        return sent

    def send_geofence_alert(self, user_token: str, geofence_data: dict[str, Any]) -> bool:
        if not self.initialized or not user_token:
            return False
        try:
            message = messaging.Message(
                notification=messaging.Notification(
                    title="High-Risk Zone Alert",
                    body=f"Entered {geofence_data.get('city', 'monitored zone')} ({geofence_data.get('risk_level', 'High Risk')}).",
                ),
                data={
                    "type": "geofence_alert",
                    "geofence_id": str(geofence_data.get("id", "")),
                    "recommendations": json.dumps(geofence_data.get("recommendations", [])),
                },
                token=user_token,
            )
            messaging.send(message)
            return True
        except Exception as exc:
            logger.warning("Failed sending geofence alert: %s", exc)
            return False


notification_service = FirebaseNotificationService()
