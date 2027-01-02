"""
2023 Official NCRB / State Open-Data Ingestion & Out-of-Sample Drift Evaluator.

Scores newly published official actuals strictly against frozen 2023 ML forecasts
(`backend/data/ncrb_district_forecasts_2023.csv`), reports honest regression/tier/PI90
coverage drift (`backend/models/ncrb_drift_report.json`), and optionally appends the
new year to the clean panel CSV and retrains the hybrid ensemble.

Usage:
    python ingest_ncrb_actuals.py path/to/ncrb_2023_actuals.csv
    python ingest_ncrb_actuals.py path/to/ncrb_2023_actuals.csv --append --retrain
"""

from __future__ import annotations

import argparse
import json
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from sklearn.metrics import accuracy_score, f1_score, mean_absolute_error, mean_squared_error, r2_score

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
MODELS_DIR = BASE_DIR / "models"


def _canon(value: Any) -> str:
    return re.sub(r"[^a-z0-9]", "", re.sub(r"^the\s+", "", str(value or "").strip().lower()))


def normalize_actuals_frame(df: pd.DataFrame) -> pd.DataFrame:
    """Normalize flexible column names from official NCRB/state CSVs."""
    col_map: dict[str, str] = {}
    for c in df.columns:
        low = re.sub(r"[^a-z0-9]+", "_", str(c).strip().lower()).strip("_")
        if low in {"year", "yr", "crime_year"}:
            col_map[c] = "year"
        elif low in {"state_name", "state", "state_ut", "st_nm"}:
            col_map[c] = "state_name"
        elif low in {"district_name", "district", "dist_name", "dist"}:
            col_map[c] = "district_name"
        # IPC and combined IPC + SLL totals use different category definitions.
        elif low in {"total_crimes", "total"}:
            col_map[c] = "total_crimes"
        elif low in {"violent_total", "violent"}:
            col_map[c] = "violent_total"
        elif low in {"women_child_total", "women_child"}:
            col_map[c] = "women_child_total"
        elif low in {"cyber_financial_total", "cyber_financial"}:
            col_map[c] = "cyber_financial_total"
        elif low in {"property_total", "property"}:
            col_map[c] = "property_total"

    out = df.rename(columns=col_map).copy()
    if out.columns.duplicated().any():
        raise ValueError("Multiple columns map to the same field.")
    required = {"year", "state_name", "district_name", "total_crimes"}
    missing = sorted(required - set(out.columns))
    if missing:
        raise ValueError(f"Missing required columns in actuals CSV: {', '.join(missing)}")

    out["year"] = pd.to_numeric(out["year"], errors="coerce")
    out["total_crimes"] = pd.to_numeric(out["total_crimes"], errors="coerce")
    if out[list(required)].isna().any().any() or not (out["year"] == 2023).all():
        raise ValueError("Expected complete 2023 district rows for the frozen 2023 forecast.")
    counts = out["total_crimes"]
    if (counts < 0).any() or (counts % 1 != 0).any():
        raise ValueError("Crime counts must be non-negative whole numbers.")
    out["total_crimes"] = counts.astype(int)
    out["state_key"] = out["state_name"].map(_canon)
    out["district_key"] = out["district_name"].map(_canon)
    return out


def score_actuals_against_forecasts(
    actuals_df: pd.DataFrame,
    forecast_df: pd.DataFrame,
    tertile_thresholds: list[float] | None = None,
) -> dict[str, Any]:
    """Compute true out-of-sample error & calibration drift vs frozen 2023 forecasts."""
    norm = normalize_actuals_frame(actuals_df)
    target_year = 2023
    yr_rows = norm[norm["year"] == target_year]
    keys = ["state_key", "district_key"]
    if yr_rows.empty or yr_rows[keys].eq("").any().any() or yr_rows.duplicated(keys).any():
        raise ValueError("Expected unique, named districts for 2023.")

    fc = forecast_df.copy()
    fc["state_key"] = fc["state_name"].map(_canon)
    fc["district_key"] = fc["district_name"].map(_canon)

    merged = yr_rows.merge(
        fc,
        on=["state_key", "district_key"],
        validate="one_to_one",
        suffixes=("_actual", "_forecast"),
        how="inner",
    )
    if merged.empty:
        raise ValueError("Zero districts matched between uploaded actuals and stored 2023 forecasts.")

    y_true = merged["total_crimes"].to_numpy(dtype=np.float64)
    y_pred = merged["forecast_2023_total"].to_numpy(dtype=np.float64)
    low_90 = merged["forecast_2023_low_90"].to_numpy(dtype=np.float64)
    high_90 = merged["forecast_2023_high_90"].to_numpy(dtype=np.float64)

    y_true_log = np.log1p(y_true)
    y_pred_log = np.log1p(np.maximum(0.0, y_pred))
    rel_err = np.abs(y_pred - y_true) / np.maximum(y_true, 10.0)
    pi_cov = float(((y_true >= low_90) & (y_true <= high_90)).mean())
    r2_l = float(r2_score(y_true_log, y_pred_log)) if len(merged) >= 2 else 0.0
    r2_r = float(r2_score(y_true, y_pred)) if len(merged) >= 2 else 0.0
    rmse_l = float(np.sqrt(mean_squared_error(y_true_log, y_pred_log)))
    mae_r = float(mean_absolute_error(y_true, y_pred))
    persistence_mae = None
    if "actual_2022_total" in merged:
        persistence_mae = float(mean_absolute_error(y_true, merged["actual_2022_total"]))
    mean_bias_pct = float(((y_pred.sum() - y_true.sum()) / max(1.0, y_true.sum())) * 100.0)

    # Risk-tier accuracy using stored training tertiles
    tier_labels = ["Low", "Medium", "High"]
    if not tertile_thresholds or len(tertile_thresholds) != 2:
        tertile_thresholds = [699.7, 1790.6]
    true_tier_idx = np.digitize(y_true, bins=tertile_thresholds)
    pred_tier_idx = np.array([tier_labels.index(str(t)) if str(t) in tier_labels else 1 for t in merged["predicted_risk_tier"]])
    tier_acc = float(accuracy_score(true_tier_idx, pred_tier_idx))
    macro_f1 = float(f1_score(true_tier_idx, pred_tier_idx, average="macro", zero_division=0))

    # Honest drift classification vs 2022 holdout baseline (R2_log=0.9228, PI90=0.870, TierAcc=0.8186)
    if r2_l < 0.85 or pi_cov < 0.78 or tier_acc < 0.74:
        drift_status = "RETRAIN_RECOMMENDED"
    elif r2_l < 0.89 or pi_cov < 0.83 or abs(mean_bias_pct) > 10.0:
        drift_status = "DRIFT_WARNING"
    else:
        drift_status = "OK"

    if len(merged) < len(fc) or len(merged) < len(norm) or len(merged) < 2:
        drift_status = "PARTIAL_COVERAGE"
    return {
        "unmatched_actuals": len(norm) - len(merged),
        "unmatched_forecasts": len(fc) - len(merged),
        "evaluated_at": datetime.now(timezone.utc).isoformat(),
        "actuals_year": target_year,
        "matched_districts": int(len(merged)),
        "forecast_districts_total": int(len(fc)),
        "drift_status": drift_status,
        "metrics": {
            "r2_log": round(r2_l, 4),
            "r2_raw": round(r2_r, 4),
            "rmse_log": round(rmse_l, 4),
            "mae_raw": round(mae_r, 1),
            "persistence_mae": round(persistence_mae, 1) if persistence_mae is not None else None,
            "within_25pct": round(float((rel_err <= 0.25).mean()), 4),
            "pi90_actual_coverage": round(pi_cov, 4),
            "tier_accuracy": round(tier_acc, 4),
            "tier_macro_f1": round(macro_f1, 4),
            "matched_bias_pct": round(mean_bias_pct, 2),
            "national_bias_pct": round(mean_bias_pct, 2) if drift_status != "PARTIAL_COVERAGE" else None,
        },
        "baseline_2022_reference": {
            "r2_log": 0.9228,
            "rmse_log": 0.4423,
            "pi90_actual_coverage": 0.870,
            "tier_accuracy": 0.8186,
        },
    }


def ingest_actuals_csv(
    csv_path: Path,
    *,
    append_to_panel: bool = False,
    retrain: bool = False,
    data_dir: Path | None = None,
    models_dir: Path | None = None,
) -> dict[str, Any]:
    d_dir = data_dir or DATA_DIR
    m_dir = models_dir or MODELS_DIR
    forecast_path = d_dir / "ncrb_district_forecasts_2023.csv"
    panel_path = d_dir / "ncrb_district_2017_2022.csv"
    metrics_path = m_dir / "ncrb_ensemble_metrics.json"
    drift_path = m_dir / "ncrb_drift_report.json"

    if not forecast_path.exists():
        raise FileNotFoundError(f"Missing frozen forecasts: {forecast_path}")

    raw = pd.read_csv(csv_path)
    forecast_df = pd.read_csv(forecast_path)
    tertiles = None
    if metrics_path.exists():
        em = json.loads(metrics_path.read_text(encoding="utf-8"))
        tertiles = em.get("classification_ensemble", {}).get("train_tertile_thresholds")

    report = score_actuals_against_forecasts(raw, forecast_df, tertile_thresholds=tertiles)
    if (append_to_panel or retrain) and report["drift_status"] == "PARTIAL_COVERAGE":
        raise ValueError("Resolve all unmatched districts before appending or training.")
    if append_to_panel or retrain:
        required_counts = {"violent_total", "women_child_total", "cyber_financial_total", "property_total"}
        categories = normalize_actuals_frame(raw).reindex(columns=sorted(required_counts)).apply(pd.to_numeric, errors="coerce")
        if categories.isna().any().any() or (categories < 0).any().any() or (categories % 1 != 0).any().any():
            raise ValueError("Appending or training requires complete, non-negative category counts.")
    m_dir.mkdir(parents=True, exist_ok=True)
    drift_path.write_text(json.dumps(report, indent=2), encoding="utf-8")

    if append_to_panel and panel_path.exists():
        norm = normalize_actuals_frame(raw)
        panel = pd.read_csv(panel_path)
        code_map = (
            panel[["state_name", "district_name", "state_code", "district_code"]]
            .drop_duplicates()
            .assign(state_key=lambda x: x["state_name"].map(_canon), district_key=lambda x: x["district_name"].map(_canon))
        )
        matched = norm.merge(code_map[["state_key", "district_key", "state_code", "district_code"]], on=["state_key", "district_key"], how="inner")
        for col in panel.columns:
            if col not in matched.columns:
                matched[col] = 0
        matched = matched[panel.columns]
        combined = pd.concat([panel, matched], ignore_index=True).drop_duplicates(
            subset=["year", "state_code", "district_code"], keep="last"
        )
        combined.sort_values(["state_code", "district_code", "year"]).to_csv(panel_path, index=False)
        report["appended_rows"] = int(len(matched))

    if retrain:
        from train_hybrid_ensemble import train_hybrid_ensemble

        train_hybrid_ensemble()
        report["retrained"] = True

    return report


def main() -> None:
    parser = argparse.ArgumentParser(description="Score and ingest 2023 official NCRB actuals.")
    parser.add_argument("csv_path", type=Path, help="Path to official 2023 district CSV")
    parser.add_argument("--append", action="store_true", help="Append matched actuals to clean panel CSV")
    parser.add_argument("--retrain", action="store_true", help="Retrain hybrid ensemble after appending")
    args = parser.parse_args()
    res = ingest_actuals_csv(args.csv_path, append_to_panel=args.append, retrain=args.retrain)
    print(json.dumps(res, indent=2))


if __name__ == "__main__":
    main()
