"""
Official NCRB District Intelligence Service.
Serves cleaned 2017-2022 NCRB district records (25 categories), 2001-2014 historical
IPC trends, and leak-free ML 2023 forecasts with 90% prediction intervals.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import logging
import math
import os
import re
import threading
import time
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
import requests

from config import Config
from train_hybrid_ensemble import (
    FEATURE_COLS,
    build_forecast_frame,
    compute_conformal_halfwidth,
)

logger = logging.getLogger(__name__)

# Common city/geocoder aliases -> NCRB canonical district substring
CITY_DISTRICT_ALIASES: dict[str, str] = {
    "bangalore": "bengaluru urban",
    "bengaluru": "bengaluru urban",
    "new delhi": "new delhi",
    "delhi": "new delhi",
    "mumbai": "mumbai",
    "bombay": "mumbai",
    "calcutta": "kolkata",
    "madras": "chennai",
    "gurgaon": "gurugram",
    "allahabad": "prayagraj",
    "poona": "pune",
    "baroda": "vadodara",
    "benares": "varanasi",
    "kanpur": "kanpur nagar",
    "trivandrum": "thiruvananthapuram",
    "cochin": "ernakulam",
    "mysore": "mysuru",
    "mangalore": "dakshina kannada",
    "vizag": "visakhapatnam",
    "noida": "gautam buddha nagar",
    "secunderabad": "hyderabad",
}


def _canon(value: str | None) -> str:
    return re.sub(r"[^a-z0-9]", "", str(value or "").lower())


def _ensure_ensemble_artifact(eb_path: Path, url: str | None = None, expected_sha256: str | None = None) -> bool:
    """Download missing ensemble artifact over HTTPS with hard size cap and optional SHA-256 verification."""
    if eb_path.exists():
        return True
    src_url = (url if url is not None else Config.ENSEMBLE_MODEL_URL).strip()
    if not src_url:
        return False
    if not src_url.lower().startswith("https://"):
        logger.warning("Refusing non-HTTPS ENSEMBLE_MODEL_URL: %s", src_url)
        return False

    expected = (expected_sha256 if expected_sha256 is not None else Config.ENSEMBLE_MODEL_SHA256).strip().lower()
    max_bytes = 100 * 1024 * 1024
    eb_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = eb_path.with_name(f"{eb_path.name}.{os.getpid()}.part")

    try:
        logger.info("Downloading NCRB hybrid ensemble artifact from configured HTTPS URL...")
        sha = hashlib.sha256()
        written = 0
        with requests.get(src_url, stream=True, timeout=60) as resp:
            resp.raise_for_status()
            with open(tmp_path, "wb") as fh:
                for chunk in resp.iter_content(chunk_size=1024 * 1024):
                    if not chunk:
                        continue
                    written += len(chunk)
                    if written > max_bytes:
                        raise ValueError("Ensemble download exceeded 100 MB safety limit.")
                    sha.update(chunk)
                    fh.write(chunk)
        digest = sha.hexdigest().lower()
        if expected and not hmac.compare_digest(digest, expected):
            raise ValueError(f"Ensemble SHA-256 mismatch (got {digest[:12]}..., expected {expected[:12]}...).")
        os.replace(tmp_path, eb_path)
        logger.info("Downloaded verified NCRB hybrid ensemble artifact (%d bytes, sha256=%s...).", written, digest[:12])
        return True
    except Exception as exc:
        logger.warning("Failed downloading ensemble artifact: %s", exc)
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)
        return False


class NCRBService:
    def __init__(self, data_dir: Path | None = None, models_dir: Path | None = None) -> None:
        self.data_dir = data_dir or (Config.BASE_DIR / "data")
        self.models_dir = models_dir or (Config.BASE_DIR / "models")
        self._lock = threading.RLock()
        self.panel_df: pd.DataFrame | None = None
        self.forecast_df: pd.DataFrame | None = None
        self.ipc_hist_df: pd.DataFrame | None = None
        self.metrics: dict[str, Any] = {}
        self.ensemble_report: dict[str, Any] = {}
        self.drift_report: dict[str, Any] = {}
        self.ensemble_bundle: dict[str, Any] | None = None
        self._f23_lookup: dict[tuple[int, int], pd.Series] = {}
        self.available: bool = False
        self.load()

    def load(self) -> bool:
        with self._lock:
            try:
                p_path = self.data_dir / "ncrb_district_2017_2022.csv"
                f_path = self.data_dir / "ncrb_district_forecasts_2023.csv"
                h_path = self.data_dir / "ncrb_ipc_2001_2014.csv"
                m_path = self.models_dir / "ncrb_model_metrics.json"
                em_path = self.models_dir / "ncrb_ensemble_metrics.json"
                dr_path = self.models_dir / "ncrb_drift_report.json"
                eb_path = self.models_dir / "ncrb_hybrid_ensemble.pkl"

                if not (p_path.exists() and f_path.exists()):
                    logger.info("NCRB processed artifacts not yet present; NCRB endpoints in standby.")
                    self.available = False
                    return False

                self.panel_df = pd.read_csv(p_path)
                self.forecast_df = pd.read_csv(f_path)
                self.forecast_df["state_key"] = self.forecast_df["state_name"].map(_canon)
                self.forecast_df["district_key"] = self.forecast_df["district_name"].map(_canon)

                if h_path.exists():
                    self.ipc_hist_df = pd.read_csv(h_path)
                if m_path.exists():
                    with open(m_path, "r", encoding="utf-8") as fh:
                        self.metrics = json.load(fh)
                if em_path.exists():
                    with open(em_path, "r", encoding="utf-8") as fh:
                        self.ensemble_report = json.load(fh)
                if dr_path.exists():
                    with open(dr_path, "r", encoding="utf-8") as fh:
                        self.drift_report = json.load(fh)
                else:
                    self.drift_report = {}
                if not eb_path.exists():
                    _ensure_ensemble_artifact(eb_path)
                if eb_path.exists():
                    try:
                        self.ensemble_bundle = joblib.load(eb_path)
                        # Precompute 2023 causal feature vectors once for fast live inference
                        f23 = build_forecast_frame(self.panel_df)
                        self._f23_lookup = {
                            (int(r["state_code"]), int(r["district_code"])): r
                            for _, r in f23.iterrows()
                        }
                        # Warm up the serialized ensemble once so first HTTP call avoids cold jitter
                        self.available = True
                        if self._f23_lookup:
                            warm_sc, warm_dc = next(iter(self._f23_lookup.keys()))
                            self.predict_live(warm_sc, warm_dc, 0.0)
                    except Exception as ens_exc:
                        logger.warning(
                            "Hybrid ensemble bundle failed to load (%s); CSV analytics & forecasts remain active.",
                            ens_exc,
                        )
                        self.ensemble_bundle = None
                        self._f23_lookup = {}
                else:
                    self.ensemble_bundle = None
                    self._f23_lookup = {}

                self.available = True
                logger.info(
                    "NCRBService loaded: %d district-year rows, %d 2023 forecasts, ensemble=%s.",
                    len(self.panel_df),
                    len(self.forecast_df),
                    self.ensemble_bundle is not None,
                )
                return True
            except Exception as exc:
                logger.exception("Failed loading NCRBService artifacts: %s", exc)
                self.available = False
                return False

    def get_metrics(self) -> dict[str, Any]:
        if not self.available:
            return {"success": False, "available": False, "error": "NCRB model artifacts not built yet."}
        return {"success": True, "available": True, "metrics": self.metrics}

    def get_ensemble_report(self) -> dict[str, Any]:
        if not self.available or not self.ensemble_report:
            return {
                "success": False,
                "available": False,
                "error": "Hybrid ensemble report not built yet. Run train_hybrid_ensemble.py.",
            }
        return {
            "success": True,
            "available": True,
            "live_inference_ready": self.ensemble_bundle is not None,
            "report": self.ensemble_report,
        }

    def get_drift_report(self) -> dict[str, Any]:
        if not self.drift_report:
            return {
                "success": True,
                "status": "AWAITING_ACTUALS",
                "message": "No post-2022 official NCRB actuals ingested yet. Upload via /api/admin/ncrb/ingest-actuals or run backend/ingest_ncrb_actuals.py.",
                "baseline_2022_reference": {
                    "r2_log": self.ensemble_report.get("regression_ensemble", {}).get("selected_test_metrics", {}).get("r2_log"),
                    "pi90_actual_coverage": self.ensemble_report.get("regression_ensemble", {}).get("conformal_pi90_coverage_2022"),
                    "tier_accuracy": self.ensemble_report.get("classification_ensemble", {}).get("selected_test_metrics", {}).get("accuracy"),
                },
            }
        return {"success": True, "status": self.drift_report.get("drift_status", "OK"), "report": self.drift_report}

    def predict_live(
        self,
        state_code: int,
        district_code: int,
        growth_shock_pct: float = 0.0,
        custom_lag1_total: float | None = None,
    ) -> dict[str, Any] | None:
        """Run live hybrid ensemble inference for a district with optional prior-year scenario shock."""
        if not self.available or self.ensemble_bundle is None:
            return None
        row = self._f23_lookup.get((state_code, district_code))
        if row is None:
            return None

        t0 = time.perf_counter()
        bundle = self.ensemble_bundle
        feat_cols = bundle.get("feature_columns") or FEATURE_COLS
        vec = row[feat_cols].to_numpy(dtype=np.float64, copy=True)
        col_idx = {c: i for i, c in enumerate(feat_cols)}

        orig_lag1 = float(np.expm1(vec[col_idx["lag1_log_total"]]))
        if custom_lag1_total is not None and math.isfinite(custom_lag1_total) and custom_lag1_total >= 0:
            new_lag1 = float(custom_lag1_total)
            delta_log = float(np.log1p(new_lag1) - np.log1p(max(0.0, orig_lag1)))
            eff_shock_pct = ((new_lag1 - orig_lag1) / max(1.0, orig_lag1)) * 100.0
        else:
            eff_shock_pct = float(growth_shock_pct)
            new_lag1 = max(0.0, orig_lag1 * (1.0 + eff_shock_pct / 100.0))
            delta_log = float(np.log1p(new_lag1) - np.log1p(max(0.0, orig_lag1)))

        if abs(delta_log) > 1e-9:
            vec[col_idx["lag1_log_total"]] = np.clip(vec[col_idx["lag1_log_total"]] + delta_log, 0.0, 14.0)
            for c in ("lag1_log_violent", "lag1_log_women", "lag1_log_cyber", "lag1_log_property", "lag1_log_other"):
                if c in col_idx:
                    vec[col_idx[c]] = np.clip(vec[col_idx[c]] + delta_log, 0.0, 14.0)
            if "yoy_log_diff" in col_idx:
                vec[col_idx["yoy_log_diff"]] = np.clip(vec[col_idx["yoy_log_diff"]] + delta_log, -3.0, 3.0)
            if "lag1_vs_mean_log" in col_idx:
                vec[col_idx["lag1_vs_mean_log"]] = np.clip(vec[col_idx["lag1_vs_mean_log"]] + delta_log, -3.0, 3.0)
            if "ema_prev_log_total" in col_idx:
                vec[col_idx["ema_prev_log_total"]] = np.clip(vec[col_idx["ema_prev_log_total"]] + 0.65 * delta_log, 0.0, 14.0)
            if "district_vs_state_log" in col_idx:
                vec[col_idx["district_vs_state_log"]] = vec[col_idx["district_vs_state_log"]] + delta_log

        X = vec.reshape(1, -1)
        reg_art = bundle["regression"]
        clf_art = bundle["classification"]
        bin_art = bundle["binary_ensemble"]

        # Run each base model exactly ONCE (eliminates duplicate inference passes in live endpoint)
        reg_names = reg_art["model_names"]
        reg_preds_log = np.array(
            [float(np.clip(reg_art["base_models"][n].predict(X)[0], 0.0, 14.0)) for n in reg_names],
            dtype=np.float64,
        )
        stable_names = reg_art.get("stable_names") or reg_names
        stable_idx = [reg_names.index(n) for n in stable_names if n in reg_names] or list(range(len(reg_names)))
        reg_std_val = max(float(reg_preds_log[stable_idx].std()), 0.05)
        r_kind = reg_art["winner_kind"]
        if r_kind == "ensemble_equal":
            pred_log_val = float(reg_preds_log[stable_idx].mean())
        elif r_kind == "ensemble_weighted":
            pred_log_val = float(np.clip(reg_preds_log @ reg_art["opt_weights"], 0.0, 14.0))
        elif r_kind == "ensemble_blending":
            pred_log_val = float(np.clip(reg_preds_log @ reg_art["blend_weights"], 0.0, 14.0))
        elif r_kind == "ensemble_stacking":
            pred_log_val = float(np.clip(reg_art["stack_meta"].predict(reg_preds_log[stable_idx].reshape(1, -1))[0], 0.0, 14.0))
        else:
            pred_log_val = float(reg_preds_log[reg_names.index(reg_art["best_individual_name"])])

        hw = float(compute_conformal_halfwidth(reg_art, np.array([pred_log_val]), np.array([reg_std_val]))[0])
        est_total = int(round(max(0.0, float(np.expm1(pred_log_val)))))
        low_90 = int(round(max(0.0, float(np.expm1(max(0.0, pred_log_val - hw))))))
        high_90 = int(round(max(0.0, float(np.expm1(pred_log_val + hw)))))
        per_model_volume = {
            n: int(round(max(0.0, float(np.expm1(v)))))
            for n, v in zip(reg_names, reg_preds_log)
        }

        tier_labels = bundle.get("tier_labels", ["Low", "Medium", "High"])
        clf_names = clf_art["model_names"]
        clf_probas_list = [clf_art["base_models"][n].predict_proba(X)[0] for n in clf_names]
        stacked = np.stack(clf_probas_list, axis=0)
        clf_std_val = float(stacked.std(axis=0).mean())
        c_kind = clf_art["winner_kind"]
        if c_kind == "ensemble_equal":
            raw_p = stacked.mean(axis=0)
        elif c_kind == "ensemble_weighted":
            raw_p = sum(w * p for w, p in zip(clf_art["opt_weights"], clf_probas_list))
        elif c_kind == "ensemble_blending":
            raw_p = sum(w * p for w, p in zip(clf_art["blend_weights"], clf_probas_list))
        elif c_kind == "ensemble_stacking":
            raw_p = clf_art["stack_meta"].predict_proba(np.hstack(clf_probas_list).reshape(1, -1))[0]
        else:
            raw_p = clf_probas_list[clf_names.index(clf_art["best_individual_name"])]
        if clf_art.get("calibrator") is not None:
            raw_p = clf_art["calibrator"].transform(raw_p.reshape(1, -1))[0]
        probs = np.clip(raw_p, 1e-6, 1.0)
        probs = probs / probs.sum()
        tier_idx = int(np.argmax(probs))
        entropy = float(-np.sum(probs * np.log(np.clip(probs, 1e-9, 1.0))) / np.log(3.0))
        conf_label = "High" if entropy < 0.35 else ("Moderate" if entropy < 0.65 else "Low")

        per_model_tier_probs = {
            n: {tier_labels[i]: round(float(p[i]), 3) for i in range(len(tier_labels))}
            for n, p in zip(clf_names, clf_probas_list)
        }

        reg_std = np.array([reg_std_val])
        clf_std = np.array([clf_std_val])

        bin_prob = float(
            sum(
                w * bin_art["models"][n].predict_proba(X)[0, 1]
                for n, w in zip(bin_art["model_names"], bin_art["weights"])
            )
        )
        inference_ms = round((time.perf_counter() - t0) * 1000.0, 2)

        baseline_row = None
        if self.forecast_df is not None:
            hit = self.forecast_df[
                (self.forecast_df["state_code"] == state_code) & (self.forecast_df["district_code"] == district_code)
            ]
            if not hit.empty:
                baseline_row = hit.iloc[0]

        return {
            "state_code": state_code,
            "state_name": str(row["state_name"]),
            "district_code": district_code,
            "district_name": str(row["district_name"]),
            "scenario": {
                "growth_shock_pct": round(eff_shock_pct, 1),
                "original_lag1_total": int(round(orig_lag1)),
                "adjusted_lag1_total": int(round(new_lag1)),
            },
            "baseline_forecast_2023_total": int(baseline_row["forecast_2023_total"]) if baseline_row is not None else est_total,
            "forecast_2023_total": est_total,
            "forecast_2023_low_90": low_90,
            "forecast_2023_high_90": high_90,
            "delta_vs_baseline": int(est_total - int(baseline_row["forecast_2023_total"])) if baseline_row is not None else 0,
            "yoy_vs_adjusted_lag1_pct": round(((est_total - new_lag1) / max(1.0, new_lag1)) * 100.0, 1),
            "predicted_risk_tier": tier_labels[tier_idx],
            "tier_probabilities": {
                tier_labels[i]: round(float(probs[i]), 4) for i in range(len(tier_labels))
            },
            "high_risk_top25_prob": round(bin_prob, 4),
            "ensemble_uncertainty_std": round(float(reg_std[0]), 4),
            "tier_disagreement_std": round(float(clf_std[0]), 4),
            "prediction_entropy": round(entropy, 3),
            "confidence_label": conf_label,
            "per_model_volume_predictions": per_model_volume,
            "per_model_tier_probs": per_model_tier_probs,
            "regression_weights": {
                n: round(float(w), 4) for n, w in zip(reg_art["model_names"], reg_art["opt_weights"])
            },
            "classification_weights": {
                n: round(float(w), 4) for n, w in zip(clf_art["model_names"], clf_art["opt_weights"])
            },
            "architecture": {
                "regression": reg_art["winner_name"],
                "classification": clf_art["winner_name"],
                "calibration_method": clf_art.get("calibration_method", "none"),
            },
            "inference_ms": inference_ms,
        }

    def get_overview(self) -> dict[str, Any]:
        if not self.available or self.panel_df is None or self.forecast_df is None:
            return {"success": False, "available": False, "error": "NCRB dataset not loaded."}

        p = self.panel_df
        f = self.forecast_df

        yearly = (
            p.groupby("year", as_index=False)[
                ["total_crimes", "violent_total", "women_child_total", "cyber_financial_total", "property_total"]
            ]
            .sum()
            .sort_values("year")
        )
        yearly_series = [
            {
                "year": int(r["year"]),
                "total": int(r["total_crimes"]),
                "violent": int(r["violent_total"]),
                "women_child": int(r["women_child_total"]),
                "cyber_financial": int(r["cyber_financial_total"]),
                "property": int(r["property_total"]),
                "is_forecast": False,
            }
            for _, r in yearly.iterrows()
        ]
        # Append 2023 national forecast rollup
        yearly_series.append(
            {
                "year": 2023,
                "total": int(f["forecast_2023_total"].sum()),
                "low_90": int(f["forecast_2023_low_90"].sum()),
                "high_90": int(f["forecast_2023_high_90"].sum()),
                "violent": int(f["forecast_2023_violent"].sum()),
                "women_child": int(f["forecast_2023_women_child"].sum()),
                "cyber_financial": int(f["forecast_2023_cyber_financial"].sum()),
                "property": int(f["forecast_2023_property"].sum()),
                "is_forecast": True,
            }
        )

        # Latest 2022 top crime heads
        p22 = p[p["year"] == 2022]
        skip = {
            "year",
            "state_code",
            "district_code",
            "n_registration_circles",
            "state_name",
            "district_name",
            "state_key",
            "district_key",
            "total_crimes",
            "violent_total",
            "women_child_total",
            "cyber_financial_total",
            "property_total",
        }
        cat_cols = [c for c in p.columns if c not in skip]
        top_categories = {
            c.replace("_", " ").title(): int(p22[c].sum())
            for c in p22[cat_cols].sum().sort_values(ascending=False).head(10).index
        }

        tier_counts = {str(k): int(v) for k, v in f["predicted_risk_tier"].value_counts().items()}

        return {
            "success": True,
            "available": True,
            "summary": {
                "states_count": int(p["state_name"].nunique()),
                "districts_count": int(p[["state_code", "district_code"]].drop_duplicates().shape[0]),
                "panel_rows": int(len(p)),
                "years_span": f"{int(p['year'].min())} - {int(p['year'].max())}",
                "total_2022": int(p22["total_crimes"].sum()),
                "forecast_2023": int(f["forecast_2023_total"].sum()),
                "yoy_2022_2023_pct": round(
                    ((int(f["forecast_2023_total"].sum()) - int(p22["total_crimes"].sum())) / max(1, int(p22["total_crimes"].sum()))) * 100.0,
                    2,
                ),
                "high_risk_districts": int(tier_counts.get("High", 0)),
                "medium_risk_districts": int(tier_counts.get("Medium", 0)),
                "low_risk_districts": int(tier_counts.get("Low", 0)),
            },
            "yearly_series": yearly_series,
            "top_categories_2022": top_categories,
            "top_districts": f.head(10).to_dict(orient="records"),
            "tier_counts": tier_counts,
            "model_summary": {
                "volume_model": self.metrics.get("volume_regression", {}).get("selected_model"),
                "r2_log": self.metrics.get("volume_regression", {}).get("metrics", {}).get("r2_log"),
                "r2_raw": self.metrics.get("volume_regression", {}).get("metrics", {}).get("r2_raw"),
                "within_25pct": self.metrics.get("volume_regression", {}).get("metrics", {}).get("within_25pct"),
                "tier_model": self.metrics.get("risk_tier_classification", {}).get("selected_model"),
                "tier_accuracy": self.metrics.get("risk_tier_classification", {}).get("metrics", {}).get("accuracy"),
                "tier_roc_auc": self.metrics.get("risk_tier_classification", {}).get("metrics", {}).get("roc_auc_ovr"),
                "binary_roc_auc": self.metrics.get("binary_high_risk_detector", {}).get("roc_auc"),
                "binary_accuracy": self.metrics.get("binary_high_risk_detector", {}).get("accuracy"),
            },
        }

    def list_states(self) -> list[dict[str, Any]]:
        if not self.available or self.forecast_df is None or self.panel_df is None:
            return []
        f = self.forecast_df
        grp = (
            f.groupby(["state_code", "state_name"], as_index=False)
            .agg(
                districts=("district_code", "count"),
                actual_2022_total=("actual_2022_total", "sum"),
                forecast_2023_total=("forecast_2023_total", "sum"),
                forecast_2023_violent=("forecast_2023_violent", "sum"),
                forecast_2023_women_child=("forecast_2023_women_child", "sum"),
                forecast_2023_cyber_financial=("forecast_2023_cyber_financial", "sum"),
                high_risk_districts=("predicted_risk_tier", lambda s: int((s == "High").sum())),
            )
            .sort_values("forecast_2023_total", ascending=False)
        )
        grp["yoy_change_pct"] = (
            (grp["forecast_2023_total"] - grp["actual_2022_total"]) / grp["actual_2022_total"].clip(lower=1) * 100.0
        ).round(1)
        return grp.to_dict(orient="records")

    def list_districts(
        self,
        state: str | None = None,
        query: str | None = None,
        tier: str | None = None,
        sort_by: str = "forecast_2023_total",
        limit: int = 100,
    ) -> list[dict[str, Any]]:
        if not self.available or self.forecast_df is None:
            return []
        df = self.forecast_df
        if state and state.strip().upper() != "ALL":
            df = df[df["state_name"].str.lower() == state.strip().lower()]
        if tier and tier.strip().upper() != "ALL":
            df = df[df["predicted_risk_tier"].str.lower() == tier.strip().lower()]
        if query and query.strip():
            q = query.strip().lower()
            df = df[
                df["district_name"].str.lower().str.contains(q, na=False, regex=False)
                | df["state_name"].str.lower().str.contains(q, na=False, regex=False)
            ]

        allowed_sorts = {
            "forecast_2023_total",
            "actual_2022_total",
            "yoy_change_pct",
            "high_risk_top25_prob",
            "forecast_2023_cyber_financial",
            "forecast_2023_violent",
            "district_name",
        }
        col = sort_by if sort_by in allowed_sorts else "forecast_2023_total"
        asc = col == "district_name"
        return df.sort_values(col, ascending=asc).head(max(1, min(850, limit))).to_dict(orient="records")

    def get_district_detail(self, state_code: int, district_code: int) -> dict[str, Any] | None:
        if not self.available or self.panel_df is None or self.forecast_df is None:
            return None
        f_rows = self.forecast_df[
            (self.forecast_df["state_code"] == state_code) & (self.forecast_df["district_code"] == district_code)
        ]
        if f_rows.empty:
            return None
        forecast = f_rows.iloc[0].to_dict()
        # Strip internal keys
        forecast.pop("state_key", None)
        forecast.pop("district_key", None)

        hist_rows = self.panel_df[
            (self.panel_df["state_code"] == state_code) & (self.panel_df["district_code"] == district_code)
        ].sort_values("year")

        skip = {
            "year",
            "state_code",
            "district_code",
            "n_registration_circles",
            "state_name",
            "district_name",
            "state_key",
            "district_key",
            "total_crimes",
            "violent_total",
            "women_child_total",
            "cyber_financial_total",
            "property_total",
        }
        cat_cols = [c for c in hist_rows.columns if c not in skip]
        latest = hist_rows.iloc[-1]
        categories_2022 = {
            c.replace("_", " ").title(): int(latest[c]) for c in cat_cols if int(latest[c]) > 0
        }
        categories_2022 = dict(sorted(categories_2022.items(), key=lambda kv: kv[1], reverse=True))

        history = [
            {
                "year": int(r["year"]),
                "total": int(r["total_crimes"]),
                "violent": int(r["violent_total"]),
                "women_child": int(r["women_child_total"]),
                "cyber_financial": int(r["cyber_financial_total"]),
                "property": int(r["property_total"]),
                "is_forecast": False,
            }
            for _, r in hist_rows.iterrows()
        ]

        # Match optional 2001-2014 long-run IPC archive
        ipc_history: list[dict[str, Any]] = []
        if self.ipc_hist_df is not None:
            dk = _canon(forecast["district_name"])
            sk = _canon(forecast["state_name"])
            matched = self.ipc_hist_df[
                (self.ipc_hist_df["state_key"] == sk) & (self.ipc_hist_df["district_key"] == dk)
            ].sort_values("year")
            if matched.empty:
                matched = self.ipc_hist_df[self.ipc_hist_df["district_key"] == dk].sort_values("year")
            ipc_history = [
                {
                    "year": int(r["year"]),
                    "total_ipc": int(r["total_ipc"]),
                    "murder": int(r["murder"]),
                    "rape": int(r["rape"]),
                    "theft": int(r["theft"]),
                }
                for _, r in matched.iterrows()
            ]

        return {
            "forecast": forecast,
            "history_2017_2022": history,
            "categories_2022": categories_2022,
            "ipc_history_2001_2014": ipc_history,
        }

    def lookup_for_location(
        self, district: str | None = None, city: str | None = None, state: str | None = None
    ) -> dict[str, Any] | None:
        """Resolve a geocoded Indian location to its real official NCRB district forecast."""
        if not self.available or self.forecast_df is None:
            return None

        candidates = []
        for raw in (district, city):
            if not raw or str(raw).lower() == "unknown":
                continue
            r_low = str(raw).strip().lower()
            candidates.append(r_low)
            if r_low in CITY_DISTRICT_ALIASES:
                candidates.append(CITY_DISTRICT_ALIASES[r_low])
            # Strip trailing suffixes like 'district' or 'city'
            cleaned = re.sub(r"\b(district|city|urban|rural)\b", "", r_low).strip()
            if cleaned and cleaned != r_low:
                candidates.append(cleaned)

        if not candidates:
            return None

        f = self.forecast_df
        state_canon = _canon(state) if state and str(state).lower() != "unknown" else ""

        match_row = None
        for cand in candidates:
            ck = _canon(cand)
            if not ck:
                continue
            pool = f[f["state_key"].str.contains(state_canon[:6], na=False)] if state_canon else f
            if pool.empty:
                pool = f

            exact = pool[pool["district_key"] == ck]
            if not exact.empty:
                match_row = exact.sort_values("actual_2022_total", ascending=False).iloc[0]
                break

            sub = pool[pool["district_key"].str.contains(ck, na=False)]
            if not sub.empty:
                match_row = sub.sort_values("actual_2022_total", ascending=False).iloc[0]
                break

            if pool is not f:
                sub_all = f[f["district_key"] == ck]
                if not sub_all.empty:
                    match_row = sub_all.sort_values("actual_2022_total", ascending=False).iloc[0]
                    break

        if match_row is None:
            return None

        sc, dc = int(match_row["state_code"]), int(match_row["district_code"])
        detail = self.get_district_detail(sc, dc)
        if not detail:
            return None

        return {
            "source": "Official NCRB District Crime Dataset (2017-2022) + ML 2023 Forecast",
            "district": detail["forecast"]["district_name"],
            "state": detail["forecast"]["state_name"],
            "state_code": sc,
            "district_code": dc,
            "actual_2022_total": detail["forecast"]["actual_2022_total"],
            "forecast_2023_total": detail["forecast"]["forecast_2023_total"],
            "forecast_2023_low_90": detail["forecast"]["forecast_2023_low_90"],
            "forecast_2023_high_90": detail["forecast"]["forecast_2023_high_90"],
            "yoy_change_pct": detail["forecast"]["yoy_change_pct"],
            "predicted_risk_tier": detail["forecast"]["predicted_risk_tier"],
            "tier_probabilities": {
                "Low": detail["forecast"]["prob_low"],
                "Medium": detail["forecast"]["prob_medium"],
                "High": detail["forecast"]["prob_high"],
            },
            "high_risk_top25_prob": detail["forecast"]["high_risk_top25_prob"],
            "confidence_label": detail["forecast"].get("confidence_label"),
            "prediction_entropy": detail["forecast"].get("prediction_entropy"),
            "ensemble_uncertainty_std": detail["forecast"].get("ensemble_uncertainty_std"),
            "tier_disagreement_std": detail["forecast"].get("tier_disagreement_std"),
            "architecture_name": self.metrics.get("volume_regression", {}).get("selected_model"),
            "history_2017_2022": detail["history_2017_2022"],
            "top_categories_2022": dict(list(detail["categories_2022"].items())[:6]),
            "model_accuracy": {
                "tier_accuracy": self.metrics.get("risk_tier_classification", {}).get("metrics", {}).get("accuracy"),
                "tier_roc_auc": self.metrics.get("risk_tier_classification", {}).get("metrics", {}).get("roc_auc_ovr"),
                "volume_r2_log": self.metrics.get("volume_regression", {}).get("metrics", {}).get("r2_log"),
                "volume_within_25pct": self.metrics.get("volume_regression", {}).get("metrics", {}).get("within_25pct"),
            },
        }

    def get_historical_ipc_summary(self, state: str | None = None) -> dict[str, Any]:
        if self.ipc_hist_df is None:
            return {"success": False, "available": False}
        df = self.ipc_hist_df
        if state and state.strip().upper() != "ALL":
            df = df[df["state_name"].str.lower() == state.strip().lower()]
        yearly = (
            df.groupby("year", as_index=False)[["total_ipc", "murder", "rape", "theft", "robbery", "burglary", "cheating"]]
            .sum()
            .sort_values("year")
        )
        return {
            "success": True,
            "available": True,
            "rows": int(len(df)),
            "years": [int(y) for y in yearly["year"].tolist()],
            "series": yearly.to_dict(orient="records"),
            "states": sorted(self.ipc_hist_df["state_name"].unique().tolist()),
        }
