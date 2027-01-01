"""
SQLAlchemy ORM schema for CrimeSafe AI.
Persists incidents, SOS alerts, prediction history, admin auth/sessions,
audit logs, dataset uploads, police precincts, and saved locations.
"""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app_pkg.db import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class PoliceStation(Base):
    __tablename__ = "police_stations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(200), unique=True, nullable=False)
    city: Mapped[str] = mapped_column(String(100), index=True, nullable=False)
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    address: Mapped[str] = mapped_column(String(400), nullable=False)
    phone: Mapped[str] = mapped_column(String(50), nullable=False)
    cug_mobile: Mapped[str | None] = mapped_column(String(50), nullable=True)
    officer_in_charge: Mapped[str | None] = mapped_column(String(150), nullable=True)
    total_officers: Mapped[int] = mapped_column(Integer, default=35)
    rating: Mapped[float] = mapped_column(Float, default=4.0)
    open_now: Mapped[bool] = mapped_column(Boolean, default=True)
    facilities: Mapped[list] = mapped_column(JSON, default=list)

    def to_dict(self, distance_km: float | None = None) -> dict:
        out = {
            "id": self.id,
            "name": self.name,
            "city": self.city,
            "latitude": self.latitude,
            "longitude": self.longitude,
            "address": self.address,
            "phone": self.phone,
            "cug_mobile": self.cug_mobile,
            "officer_in_charge": self.officer_in_charge,
            "total_officers": self.total_officers,
            "rating": self.rating,
            "open_now": self.open_now,
            "facilities": self.facilities or [],
        }
        if distance_km is not None:
            out["distance_km"] = round(float(distance_km), 2)
        return out


class Journey(Base):
    """Only the most recent rounded fix, never a location trail."""

    __tablename__ = "journeys"

    owner: Mapped[str] = mapped_column(String(64), primary_key=True)
    viewer: Mapped[str] = mapped_column(String(64), unique=True)
    expires: Mapped[int] = mapped_column(Integer, index=True)
    interval: Mapped[int] = mapped_column(Integer)
    due: Mapped[int] = mapped_column(Integer)
    updated: Mapped[int] = mapped_column(Integer, default=0)
    latitude: Mapped[float | None] = mapped_column(Float)
    longitude: Mapped[float | None] = mapped_column(Float)
    status: Mapped[str] = mapped_column(String(16), default="active")


class IncidentReport(Base):
    __tablename__ = "incident_reports"
    __table_args__ = (
        Index("idx_incident_reports_status_ts", "status", "created_at"),
        Index("idx_incident_reports_coords", "latitude", "longitude"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    incident_type: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    description: Mapped[str] = mapped_column(Text, default="")
    severity: Mapped[str] = mapped_column(String(20), default="MEDIUM", index=True)
    city: Mapped[str | None] = mapped_column(String(100), nullable=True)
    locality: Mapped[str | None] = mapped_column(String(150), nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="PENDING", index=True)
    verified: Mapped[bool] = mapped_column(Boolean, default=False)
    reporter_tag: Mapped[str] = mapped_column(String(64), default="anonymous")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    reviewed_by: Mapped[str | None] = mapped_column(String(100), nullable=True)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "latitude": self.latitude,
            "longitude": self.longitude,
            "incident_type": self.incident_type,
            "description": self.description,
            "severity": self.severity,
            "city": self.city,
            "locality": self.locality,
            "status": self.status,
            "verified": self.verified,
            "timestamp": self.created_at.isoformat() if self.created_at else None,
            "reviewed_at": self.reviewed_at.isoformat() if self.reviewed_at else None,
            "reviewed_by": self.reviewed_by,
        }


class SosAlert(Base):
    __tablename__ = "sos_alerts"
    __table_args__ = (Index("idx_sos_alerts_status_ts", "status", "created_at"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    accuracy_m: Mapped[float | None] = mapped_column(Float, nullable=True)
    user_ref: Mapped[str] = mapped_column(String(80), default="anonymous")
    status: Mapped[str] = mapped_column(String(20), default="ACTIVE", index=True)
    note: Mapped[str] = mapped_column(String(300), default="")
    responders_notified: Mapped[int] = mapped_column(Integer, default=0)
    nearest_station_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    resolved_by: Mapped[str | None] = mapped_column(String(100), nullable=True)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "latitude": self.latitude,
            "longitude": self.longitude,
            "accuracy_m": self.accuracy_m,
            "user_ref": self.user_ref,
            "status": self.status,
            "note": self.note,
            "responders_notified": self.responders_notified,
            "nearest_station_name": self.nearest_station_name,
            "timestamp": self.created_at.isoformat() if self.created_at else None,
            "resolved_at": self.resolved_at.isoformat() if self.resolved_at else None,
            "resolved_by": self.resolved_by,
        }


class PredictionHistory(Base):
    __tablename__ = "prediction_history"
    __table_args__ = (Index("idx_prediction_history_client_ts", "client_id", "created_at"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    client_id: Mapped[str] = mapped_column(String(80), default="public", index=True)
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    locality: Mapped[str | None] = mapped_column(String(150), nullable=True)
    city: Mapped[str | None] = mapped_column(String(100), nullable=True, index=True)
    state: Mapped[str | None] = mapped_column(String(100), nullable=True)
    probability: Mapped[float] = mapped_column(Float, nullable=False)
    risk_level: Mapped[str] = mapped_column(String(40), nullable=False)
    data_coverage: Mapped[str] = mapped_column(String(20), nullable=False)
    is_sufficient: Mapped[bool] = mapped_column(Boolean, default=True)
    hour: Mapped[int] = mapped_column(Integer, nullable=False)
    day_of_week: Mapped[int] = mapped_column(Integer, nullable=False)
    month: Mapped[int] = mapped_column(Integer, nullable=False)
    crimes_1km: Mapped[int] = mapped_column(Integer, default=0)
    crimes_5km: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "latitude": round(self.latitude, 5),
            "longitude": round(self.longitude, 5),
            "locality": self.locality,
            "city": self.city,
            "state": self.state,
            "probability": round(self.probability, 2),
            "risk_level": self.risk_level,
            "data_coverage": self.data_coverage,
            "is_sufficient": self.is_sufficient,
            "hour": self.hour,
            "day_of_week": self.day_of_week,
            "month": self.month,
            "crimes_1km": self.crimes_1km,
            "crimes_5km": self.crimes_5km,
            "timestamp": self.created_at.isoformat() if self.created_at else None,
        }


class SavedLocation(Base):
    __tablename__ = "saved_locations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    client_id: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    label: Mapped[str] = mapped_column(String(120), nullable=False)
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    city: Mapped[str | None] = mapped_column(String(100), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "label": self.label,
            "latitude": self.latitude,
            "longitude": self.longitude,
            "city": self.city,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class UploadedDataset(Base):
    __tablename__ = "uploaded_datasets"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    original_name: Mapped[str] = mapped_column(String(255), nullable=False)
    rows_detected: Mapped[int] = mapped_column(Integer, nullable=False)
    columns: Mapped[list] = mapped_column(JSON, default=list)
    cities_detected: Mapped[int] = mapped_column(Integer, default=0)
    size_bytes: Mapped[int] = mapped_column(Integer, default=0)
    uploaded_by: Mapped[str] = mapped_column(String(100), nullable=False)
    validation_status: Mapped[str] = mapped_column(String(40), default="VALIDATED")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "filename": self.filename,
            "original_name": self.original_name,
            "rows_detected": self.rows_detected,
            "columns": self.columns or [],
            "cities_detected": self.cities_detected,
            "size_bytes": self.size_bytes,
            "uploaded_by": self.uploaded_by,
            "validation_status": self.validation_status,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class AdminUser(Base):
    __tablename__ = "admin_users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    username: Mapped[str] = mapped_column(String(80), unique=True, nullable=False, index=True)
    password_hash: Mapped[str] = mapped_column(String(300), nullable=False)
    role: Mapped[str] = mapped_column(String(30), default="admin", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class AdminSession(Base):
    __tablename__ = "admin_sessions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("admin_users.id", ondelete="CASCADE"), nullable=False)
    token_hash: Mapped[str] = mapped_column(String(128), unique=True, nullable=False, index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    ip_address: Mapped[str | None] = mapped_column(String(64), nullable=True)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    actor: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    action: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    resource: Mapped[str] = mapped_column(String(150), default="")
    details: Mapped[str] = mapped_column(Text, default="")
    ip_address: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "actor": self.actor,
            "action": self.action,
            "resource": self.resource,
            "details": self.details,
            "ip_address": self.ip_address,
            "timestamp": self.created_at.isoformat() if self.created_at else None,
        }


class AlertThrottle(Base):
    __tablename__ = "alert_throttles"
    __table_args__ = (Index("idx_alert_throttle_key", "user_ref", "geofence_id"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_ref: Mapped[str] = mapped_column(String(100), nullable=False)
    geofence_id: Mapped[str] = mapped_column(String(100), nullable=False)
    alerted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)


class CitizenWatchlist(Base):
    __tablename__ = "citizen_watchlist"
    __table_args__ = (Index("idx_citizen_watchlist_user_ts", "user_id", "created_at"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(String(128), nullable=False, index=True)
    label: Mapped[str] = mapped_column(String(140), nullable=False)
    city: Mapped[str | None] = mapped_column(String(100), nullable=True)
    state: Mapped[str | None] = mapped_column(String(100), nullable=True)
    state_code: Mapped[int | None] = mapped_column(Integer, nullable=True)
    district_code: Mapped[int | None] = mapped_column(Integer, nullable=True)
    latitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    longitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "label": self.label,
            "city": self.city,
            "state": self.state,
            "state_code": self.state_code,
            "district_code": self.district_code,
            "latitude": self.latitude,
            "longitude": self.longitude,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class SafetyDigest(Base):
    __tablename__ = "safety_digests"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    invocation_id: Mapped[str] = mapped_column(String(160), unique=True, nullable=False)
    scheduled_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    total_reports: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    pending_reports: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    verified_reports: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    active_sos: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    predictions_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    summary_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "invocation_id": self.invocation_id,
            "scheduled_at": self.scheduled_at.isoformat() if self.scheduled_at else None,
            "total_reports": self.total_reports,
            "pending_reports": self.pending_reports,
            "verified_reports": self.verified_reports,
            "active_sos": self.active_sos,
            "predictions_count": self.predictions_count,
            "summary": self.summary_json or {},
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }
