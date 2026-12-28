"""
ML Model loading, leak-free inference, explainability, and uncertainty reporting.
Uses real BallTree local offense breakdowns instead of hardcoded multipliers.
"""

from __future__ import annotations

import json
import logging
import math
import os
import threading
from datetime import datetime, timezone
from typing import Any

import joblib
import numpy as np
import pandas as pd

from config import Config

logger = logging.getLogger(__name__)


def calculate_time_features(hour: int, day_of_week: int, month: int) -> dict[str, float]:
    """Cyclical sin/cos encodings matching train_model.py (0=Monday .. 6=Sunday)."""
    return {
        "hour_sin": float(np.sin(2.0 * math.pi * hour / 24.0)),
        "hour_cos": float(np.cos(2.0 * math.pi * hour / 24.0)),
        "day_sin": float(np.sin(2.0 * math.pi * day_of_week / 7.0)),
        "day_cos": float(np.cos(2.0 * math.pi * day_of_week / 7.0)),
        "month_sin": float(np.sin(2.0 * math.pi * month / 12.0)),
        "month_cos": float(np.cos(2.0 * math.pi * month / 12.0)),
    }


def classify_risk_level(probability: float) -> tuple[str, str]:
    if probability <= 35.0:
        return "Low Risk", "green"
    if probability <= 65.0:
        return "Medium Risk", "yellow"
    return "High Risk", "red"


class MLService:
    def __init__(self, model_path: str | None = None, metrics_path: str | None = None) -> None:
        self.model_path = model_path or Config.MODEL_PATH
        self.metrics_path = metrics_path or Config.METRICS_PATH
        self._lock = threading.RLock()
        self.model = None
        self.volume_model = None
        self.feature_columns: list[str] = []
        self.model_type: str = "Unavailable"
        self.selected_model_name: str = "Unavailable"
        self.metrics: dict[str, Any] = {}
        self.training_timestamp: str | None = None
        self.leakage_prevention: str = ""
        self.prior_violent_rate: float = 0.43
        self.city_daily_stats: dict[str, dict[str, float]] = {}
        self.load()

    def load(self) -> bool:
        with self._lock:
            try:
                if os.path.exists(self.model_path):
                    bundle = joblib.load(self.model_path)
                    self.model = bundle.get("model")
                    self.volume_model = bundle.get("volume_model")
                    self.feature_columns = list(bundle.get("feature_columns", []))
                    self.model_type = str(bundle.get("model_type", "CalibratedClassifierCV"))
                    self.selected_model_name = str(bundle.get("selected_model_name", self.model_type))
                    self.metrics = bundle.get("metrics", {})
                    self.training_timestamp = bundle.get("training_timestamp")
                    self.leakage_prevention = str(bundle.get("leakage_prevention", ""))
                    self.prior_violent_rate = float(bundle.get("prior_violent_rate", 0.43))
                    self.city_daily_stats = bundle.get("city_daily_stats", {})
                    logger.info("Loaded ML bundle: %s (%d features)", self.selected_model_name, len(self.feature_columns))
                    return self.model is not None
                logger.warning("Model file missing: %s", self.model_path)
            except Exception as exc:
                logger.exception("Failed to load ML bundle: %s", exc)
            return False

    def get_model_info(self) -> dict[str, Any]:
        with self._lock:
            metrics = self.metrics
            if not metrics and os.path.exists(self.metrics_path):
                with open(self.metrics_path, "r", encoding="utf-8") as fh:
                    metrics = json.load(fh)
            return {
                "success": True,
                "model_name": self.selected_model_name,
                "model_type": self.model_type,
                "status": "Loaded & Operational" if self.model is not None else "Not Loaded",
                "feature_count": len(self.feature_columns),
                "features": self.feature_columns,
                "training_timestamp": self.training_timestamp,
                "metrics": metrics,
                "is_signal_above_chance": bool(metrics.get("is_signal_above_chance", False)),
                "uncertainty_note": metrics.get("uncertainty_note", ""),
                "leakage_prevention": self.leakage_prevention
                or "Post-crime features strictly excluded; BallTree counts computed inside each CV fold.",
                "disclaimer": "Probabilistic estimate for public safety planning; prediction does not equal accusation.",
                "timestamp": datetime.now(timezone.utc).isoformat(),
            }

    def predict(
        self,
        latitude: float,
        longitude: float,
        hour: int,
        day_of_week: int,
        month: int,
        spatial_summary: dict[str, Any],
        city_name: str | None = None,
    ) -> dict[str, Any]:
        """
        Compute calibrated risk score blending honest ML violent-share estimate,
        localized BallTree density, nearest-incident proximity decay, and temporal context.
        """
        if self.model is None:
            raise RuntimeError("ML model is not loaded. Run train_model.py first.")

        time_features = calculate_time_features(hour, day_of_week, month)
        is_weekend = 1 if day_of_week in (5, 6) else 0
        is_high_risk_time = 1 if (hour >= 21 or hour <= 5) else 0

        counts = spatial_summary["counts_by_radius"]
        densities = spatial_summary["density_per_km2"]

        features_dict: dict[str, float] = {
            "Latitude": latitude,
            "Longitude": longitude,
            "crimes_500m": float(counts.get("500m", 0)),
            "crimes_1km": float(counts.get("1km", 0)),
            "crimes_3km": float(counts.get("3km", 0)),
            "crimes_5km": float(counts.get("5km", 0)),
            "density_500m": float(densities.get("500m", 0.0)),
            "density_1km": float(densities.get("1km", 0.0)),
            "density_3km": float(densities.get("3km", 0.0)),
            "density_5km": float(densities.get("5km", 0.0)),
            "hour": float(hour),
            "day_of_week": float(day_of_week),
            "month": float(month),
            "hour_sin": time_features["hour_sin"],
            "hour_cos": time_features["hour_cos"],
            "day_sin": time_features["day_sin"],
            "day_cos": time_features["day_cos"],
            "month_sin": time_features["month_sin"],
            "month_cos": time_features["month_cos"],
            "is_weekend": float(is_weekend),
            "is_high_risk_time": float(is_high_risk_time),
        }

        frame = pd.DataFrame([features_dict])
        if self.feature_columns:
            avail = [c for c in self.feature_columns if c in frame.columns]
            frame = frame[avail]

        with self._lock:
            proba = self.model.predict_proba(frame)[0]
            ml_violent_prob = float(proba[1]) if len(proba) > 1 else float(proba[0])
            above_chance = bool(self.metrics.get("is_signal_above_chance", False))

        # Historical density score normalized against empirical p95 (~250 incidents in 1km)
        c_1km = int(counts.get("1km", 0))
        c_500m = int(counts.get("500m", 0))
        dist_nearest = float(spatial_summary.get("nearest_crime_distance_km", 5.0))

        density_score = min(100.0, (c_1km / 180.0) * 100.0)
        proximity_score = math.exp(-dist_nearest / 1.5) * 100.0
        temporal_adj = 0.0
        if is_high_risk_time:
            temporal_adj += 7.0
        if is_weekend and (hour >= 21 or hour <= 4):
            temporal_adj += 5.0
        elif 9 <= hour <= 17 and not is_weekend:
            temporal_adj -= 5.0

        # Reduce ML weight honestly when violent-share signal is near chance
        ml_weight = 0.35 if above_chance else 0.15
        density_weight = 0.50 if above_chance else 0.65
        prox_weight = 0.15 if above_chance else 0.20

        composite = (
            ml_weight * (ml_violent_prob * 100.0)
            + density_weight * density_score
            + prox_weight * proximity_score
            + temporal_adj
        )
        risk_score = float(np.clip(composite, 8.0, 95.0))
        risk_level, color = classify_risk_level(risk_score)

        # Confidence reflects data coverage & model discriminative strength
        coverage = spatial_summary.get("data_coverage", "LOW")
        if coverage == "HIGH":
            confidence_label = "Moderate" if not above_chance else "High"
            uncertainty_band = 14.0 if not above_chance else 9.0
        elif coverage == "MODERATE":
            confidence_label = "Moderate" if above_chance else "Low-Moderate"
            uncertainty_band = 18.0
        else:
            confidence_label = "Low"
            uncertainty_band = 24.0

        # City expected daily volume (Task B model output if city matches)
        city_key = (city_name or "").upper().strip()
        expected_daily_volume = None
        if city_key in self.city_daily_stats:
            expected_daily_volume = round(float(self.city_daily_stats[city_key]["mean"]), 2)

        # Authentic neighborhood offense distribution from BallTree
        local_breakdown = spatial_summary.get("crime_type_breakdown") or {}
        if not local_breakdown:
            local_breakdown = {"Insufficient Local Breakdown": 1.0}

        recommendations = self._build_recommendations(risk_level, is_high_risk_time, coverage)
        factors = [
            {
                "name": "Local Density (1 km)",
                "value": f"{c_1km} records ({densities.get('1km', 0.0)} / km²)",
                "weight": f"{int(density_weight * 100)}%",
                "contribution": round(density_weight * density_score, 1),
            },
            {
                "name": "Nearest Record Proximity",
                "value": f"{dist_nearest:.3f} km",
                "weight": f"{int(prox_weight * 100)}%",
                "contribution": round(prox_weight * proximity_score, 1),
            },
            {
                "name": f"Calibrated ML Violent Share ({self.selected_model_name})",
                "value": f"{ml_violent_prob * 100:.1f}%",
                "weight": f"{int(ml_weight * 100)}%",
                "contribution": round(ml_weight * ml_violent_prob * 100.0, 1),
            },
            {
                "name": "Temporal Adjustment",
                "value": f"{temporal_adj:+.1f} pts ({'Night' if is_high_risk_time else 'Daytime'}{', Weekend' if is_weekend else ''})",
                "weight": "Heuristic",
                "contribution": round(temporal_adj, 1),
            },
        ]

        return {
            "probability": round(risk_score, 2),
            "risk_level": risk_level,
            "color": color,
            "alert": (risk_level == "High Risk") and bool(is_high_risk_time),
            "ml_violent_probability_pct": round(ml_violent_prob * 100.0, 2),
            "confidence_label": confidence_label,
            "uncertainty_interval": {
                "lower": round(max(0.0, risk_score - uncertainty_band), 1),
                "upper": round(min(100.0, risk_score + uncertainty_band), 1),
                "half_width": uncertainty_band,
            },
            "model_signal_above_chance": above_chance,
            "expected_city_daily_incidents": expected_daily_volume,
            "synthetic_extension_in_5km": int(spatial_summary.get("synthetic_extension_in_5km", 0)),
            "crime_type_probabilities": local_breakdown,
            "factors": factors,
            "explanation": {
                "local_frequency": f"{c_1km} historical records within 1 km ({c_500m} within 500 m)",
                "local_density": f"{densities.get('1km', 0.0)} incidents/km² in immediate neighborhood",
                "temporal_context": (
                    f"{'Late-night window (+7 pts)' if is_high_risk_time else 'Daytime hours'}"
                    f"{', Weekend factor (+5 pts)' if is_weekend and (hour >= 21 or hour <= 4) else ''}"
                ),
                "nearest_incident_distance": f"Nearest indexed record is {dist_nearest:.3f} km away",
            },
            "features": {
                "crimes_500m": c_500m,
                "crimes_1km": c_1km,
                "crimes_3km": int(counts.get("3km", 0)),
                "crimes_5km": int(counts.get("5km", 0)),
                "density_1km": densities.get("1km", 0.0),
                "nearest_crime_distance_km": dist_nearest,
                "cyclical_features": time_features,
            },
            "time": {
                "hour": hour,
                "day_of_week": day_of_week,
                "month": month,
                "is_weekend": bool(is_weekend),
                "is_high_risk_time": bool(is_high_risk_time),
            },
            "recommendations": recommendations,
        }

    @staticmethod
    def _build_recommendations(risk_level: str, is_night: int, coverage: str) -> list[str]:
        recs: list[str] = []
        if risk_level == "High Risk":
            recs.append("Elevated historical incident density in this perimeter. Prefer well-lit, busy main roads.")
            recs.append("Keep emergency dial 112 accessible and share live trip status with a trusted contact.")
        elif risk_level == "Medium Risk":
            recs.append("Moderate historical incident density. Maintain situational awareness in transit hubs.")
            recs.append("Avoid isolated shortcuts during late evening hours.")
        else:
            recs.append("Relatively low historical record density within 1 km. Standard personal safety applies.")

        if is_night:
            recs.append("Late-night window (21:00–05:00): verify transport details before boarding.")
        if coverage == "LOW":
            recs.append("Low historical data coverage (<5 records in 3 km): treat this estimate with caution.")
        return recs
