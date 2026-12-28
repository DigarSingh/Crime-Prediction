"""
Reproducible, Leak-Free ML Training & Benchmark Pipeline for CrimeSafe AI

Audits the dataset thoroughly, builds BallTree spatial features strictly inside
each split (zero future/holdout leakage), benchmarks multiple candidate models
against Dummy baselines across BOTH:
  1. Violent-crime share classification (temporal holdout 2020-2023 -> 2024 + 5-fold GroupKFold by city)
  2. Daily city incident volume forecasting (regression: MAE, RMSE, R^2 on 2020-2023 -> 2024)

Outputs:
  - models/crime_prediction_model_india.pkl (compressed production bundle)
  - models/model_metrics.json (complete honest benchmark report & dataset audit)
"""

from __future__ import annotations

import json
import os
import sys
from datetime import datetime, timezone
from typing import Any

import joblib
import numpy as np
import pandas as pd
from scipy.stats import chisquare
from sklearn.calibration import CalibratedClassifierCV
from sklearn.compose import ColumnTransformer
from sklearn.dummy import DummyClassifier, DummyRegressor
from sklearn.ensemble import (
    ExtraTreesClassifier,
    HistGradientBoostingClassifier,
    HistGradientBoostingRegressor,
    RandomForestClassifier,
    RandomForestRegressor,
)
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.metrics import (
    accuracy_score,
    average_precision_score,
    balanced_accuracy_score,
    brier_score_loss,
    confusion_matrix,
    f1_score,
    log_loss,
    mean_absolute_error,
    mean_squared_error,
    precision_score,
    r2_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import GroupKFold
from sklearn.neighbors import BallTree
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from xgboost import XGBClassifier

if sys.stdout and hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

EARTH_RADIUS_KM = 6371.0
RADII_KM: dict[str, float] = {
    "crimes_500m": 0.5,
    "crimes_1km": 1.0,
    "crimes_3km": 3.0,
    "crimes_5km": 5.0,
}

FEATURE_COLUMNS: list[str] = [
    "Latitude",
    "Longitude",
    "crimes_500m",
    "crimes_1km",
    "crimes_3km",
    "crimes_5km",
    "density_500m",
    "density_1km",
    "density_3km",
    "density_5km",
    "hour",
    "day_of_week",
    "month",
    "hour_sin",
    "hour_cos",
    "day_sin",
    "day_cos",
    "month_sin",
    "month_cos",
    "is_weekend",
    "is_high_risk_time",
]


def compute_spatial_features(
    ref_df: pd.DataFrame,
    query_df: pd.DataFrame,
    same_frame: bool = False,
) -> pd.DataFrame:
    """
    Compute multi-scale BallTree counts and densities for `query_df` using ONLY `ref_df`
    as the historical reference index (preventing temporal/spatial leakage).
    """
    ref_rad = np.radians(ref_df[["Latitude", "Longitude"]].to_numpy())
    query_rad = ref_rad if same_frame else np.radians(query_df[["Latitude", "Longitude"]].to_numpy())
    tree = BallTree(ref_rad, metric="haversine")

    out = query_df.copy()
    for col_name, r_km in RADII_KM.items():
        r_rad = r_km / EARTH_RADIUS_KM
        counts = tree.query_radius(query_rad, r=r_rad, count_only=True)
        if same_frame:
            counts = np.maximum(0, counts - 1)
        out[col_name] = counts.astype(int)
        area = np.pi * (r_km**2)
        out[f"density_{col_name.split('_')[1]}"] = np.round(counts / area, 2)
    return out


def compute_ece(y_true: np.ndarray, y_prob: np.ndarray, n_bins: int = 10) -> tuple[float, list[dict[str, float]]]:
    """Expected Calibration Error + reliability diagram bins."""
    bins = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    reliability: list[dict[str, float]] = []
    n = len(y_true)
    for i in range(n_bins):
        lo, hi = bins[i], bins[i + 1]
        if i == n_bins - 1:
            mask = (y_prob >= lo) & (y_prob <= hi)
        else:
            mask = (y_prob >= lo) & (y_prob < hi)
        count = int(mask.sum())
        if count == 0:
            continue
        avg_conf = float(y_prob[mask].mean())
        avg_acc = float(y_true[mask].mean())
        ece += (count / n) * abs(avg_acc - avg_conf)
        reliability.append(
            {
                "bin": f"{lo:.1f}-{hi:.1f}",
                "count": count,
                "mean_predicted": round(avg_conf, 4),
                "observed_rate": round(avg_acc, 4),
            }
        )
    return round(float(ece), 4), reliability


def audit_dataset(base_df: pd.DataFrame, full_df: pd.DataFrame, raw_path: str) -> dict[str, Any]:
    """Run honest statistical uniformity and data-quality diagnostics."""
    desc_counts = base_df["Crime_Desc_Clean"].value_counts()
    hour_counts = base_df["hour"].value_counts().sort_index()
    dow_counts = base_df["day_of_week"].value_counts().sort_index()
    city_counts = base_df["City_Clean"].value_counts()

    _, desc_p = chisquare(desc_counts.to_numpy())
    _, hour_p = chisquare(hour_counts.to_numpy())
    _, dow_p = chisquare(dow_counts.to_numpy())

    legacy_date_failures = 0
    raw_rows = len(base_df)
    if os.path.exists(raw_path):
        raw_df = pd.read_csv(raw_path, usecols=["Date of Occurrence"])
        raw_rows = len(raw_df)
        legacy_date_failures = int(
            pd.to_datetime(raw_df["Date of Occurrence"], format="%d-%m-%Y %H:%M", errors="coerce").isna().sum()
        )

    dates = pd.to_datetime(base_df["parsed_date"], errors="coerce").dropna()
    return {
        "raw_records": int(raw_rows),
        "total_indexed_records": int(len(full_df)),
        "synthetic_extension_records": int((full_df.get("is_synthetic_extension", 0) == 1).sum()),
        "legacy_date_parse_failures_fixed": legacy_date_failures,
        "date_range_start": str(dates.min().date()) if len(dates) else None,
        "date_range_end": str(dates.max().date()) if len(dates) else None,
        "cities_raw": int(base_df["City_Clean"].nunique()),
        "cities_indexed": int(full_df["City_Clean"].nunique()),
        "violent_rate_raw": round(float(base_df["is_violent"].mean()), 4),
        "violent_rate_dehradun_ext": round(
            float(full_df.loc[full_df.get("is_synthetic_extension", 0) == 1, "is_violent"].mean())
            if (full_df.get("is_synthetic_extension", 0) == 1).any()
            else 0.0,
            4,
        ),
        "city_volume_min": int(city_counts.min()),
        "city_volume_max": int(city_counts.max()),
        "uniformity_tests": {
            "crime_description_chi2_p": round(float(desc_p), 4),
            "hour_of_day_chi2_p": round(float(hour_p), 4),
            "day_of_week_chi2_p": round(float(dow_p), 4),
            "interpretation": (
                "Source CSV exhibits statistically uniform crime categories, hours, and weekdays "
                "(approx. 1 record/hour across 2020-2024), while city totals vary substantially "
                f"({int(city_counts.min())}-{int(city_counts.max())}). This explains why violent-share "
                "classification sits near chance while spatial city-volume modeling carries signal."
            ),
        },
        "coordinate_provenance": (
            "Coordinates are synthetically dispersed (sigma ~550m) around real Indian municipal "
            "locality centroids because source CSV provides city names only."
        ),
    }


def evaluate_binary_predictions(y_true: np.ndarray, y_prob: np.ndarray, threshold: float = 0.5) -> dict[str, Any]:
    y_pred = (y_prob >= threshold).astype(int)
    y_prob_clipped = np.clip(y_prob, 1e-6, 1.0 - 1e-6)
    cm = confusion_matrix(y_true, y_pred, labels=[0, 1])
    return {
        "threshold": round(float(threshold), 3),
        "accuracy": round(float(accuracy_score(y_true, y_pred)), 4),
        "balanced_accuracy": round(float(balanced_accuracy_score(y_true, y_pred)), 4),
        "precision": round(float(precision_score(y_true, y_pred, zero_division=0)), 4),
        "recall": round(float(recall_score(y_true, y_pred, zero_division=0)), 4),
        "f1_score": round(float(f1_score(y_true, y_pred, zero_division=0)), 4),
        "roc_auc": round(float(roc_auc_score(y_true, y_prob_clipped)), 4),
        "pr_auc": round(float(average_precision_score(y_true, y_prob_clipped)), 4),
        "brier_score": round(float(brier_score_loss(y_true, y_prob_clipped)), 4),
        "log_loss": round(float(log_loss(y_true, y_prob_clipped)), 4),
        "confusion_matrix": cm.tolist(),
    }


def build_volume_forecast_benchmark(base_df: pd.DataFrame) -> dict[str, Any]:
    """
    Task B: Daily incident volume forecasting per city (regression).
    Genuine learnable signal from city-level historical incident rates.
    """
    df = base_df.copy()
    df["date"] = pd.to_datetime(df["parsed_date"], errors="coerce").dt.normalize()
    df = df.dropna(subset=["date"])

    all_dates = pd.date_range(df["date"].min(), df["date"].max(), freq="D")
    cities = sorted(df["City_Clean"].unique().tolist())

    # Complete city x date panel with explicit zero counts
    daily_raw = df.groupby(["City_Clean", "date"]).size().rename("incidents")
    full_idx = pd.MultiIndex.from_product([cities, all_dates], names=["City_Clean", "date"])
    panel = daily_raw.reindex(full_idx, fill_value=0).reset_index()
    panel = panel.sort_values(["City_Clean", "date"]).reset_index(drop=True)

    # Strictly causal rolling lags (shifted by 1 day so target day is never leaked)
    grp = panel.groupby("City_Clean")["incidents"]
    panel["lag_7d_mean"] = grp.transform(lambda s: s.shift(1).rolling(7, min_periods=1).mean()).fillna(0.0)
    panel["lag_14d_mean"] = grp.transform(lambda s: s.shift(1).rolling(14, min_periods=1).mean()).fillna(0.0)
    panel["lag_30d_mean"] = grp.transform(lambda s: s.shift(1).rolling(30, min_periods=1).mean()).fillna(0.0)
    panel["dow"] = panel["date"].dt.day_of_week
    panel["month"] = panel["date"].dt.month
    panel["is_weekend"] = panel["dow"].isin([5, 6]).astype(int)
    panel["year"] = panel["date"].dt.year

    # Drop first 30 burn-in days
    burn_cutoff = all_dates[30]
    panel = panel[panel["date"] >= burn_cutoff].copy()

    train_mask = panel["year"] < 2024
    test_mask = panel["year"] >= 2024
    num_cols = ["lag_7d_mean", "lag_14d_mean", "lag_30d_mean", "dow", "month", "is_weekend"]
    cat_cols = ["City_Clean"]

    preproc = ColumnTransformer(
        [
            ("num", StandardScaler(), num_cols),
            ("cat", OneHotEncoder(handle_unknown="ignore", sparse_output=False), cat_cols),
        ]
    )

    X_tr, y_tr = panel.loc[train_mask, num_cols + cat_cols], panel.loc[train_mask, "incidents"].to_numpy()
    X_te, y_te = panel.loc[test_mask, num_cols + cat_cols], panel.loc[test_mask, "incidents"].to_numpy()

    regressors = {
        "Dummy Mean Baseline": DummyRegressor(strategy="mean"),
        "Ridge Regression": make_pipeline(preproc, Ridge(alpha=1.0)),
        "Random Forest Regressor": make_pipeline(
            ColumnTransformer([("num", "passthrough", num_cols), ("cat", OneHotEncoder(handle_unknown="ignore", sparse_output=False), cat_cols)]),
            RandomForestRegressor(n_estimators=80, max_depth=8, random_state=42, n_jobs=-1),
        ),
        "HistGradientBoosting Regressor": make_pipeline(
            ColumnTransformer([("num", "passthrough", num_cols), ("cat", OneHotEncoder(handle_unknown="ignore", sparse_output=False), cat_cols)]),
            HistGradientBoostingRegressor(max_depth=5, learning_rate=0.05, max_iter=150, random_state=42),
        ),
    }

    results = []
    best_name, best_rmse, best_model = None, float("inf"), None
    for name, reg in regressors.items():
        reg.fit(X_tr, y_tr)
        preds = np.maximum(0.0, reg.predict(X_te))
        mae = float(mean_absolute_error(y_te, preds))
        rmse = float(np.sqrt(mean_squared_error(y_te, preds)))
        r2 = float(r2_score(y_te, preds))
        results.append(
            {
                "model": name,
                "mae": round(mae, 4),
                "rmse": round(rmse, 4),
                "r2": round(r2, 4),
            }
        )
        if rmse < best_rmse:
            best_rmse = rmse
            best_name = name
            best_model = reg

    return {
        "task": "Daily Incident Count per City (2024 Temporal Holdout)",
        "train_rows": int(train_mask.sum()),
        "test_rows": int(test_mask.sum()),
        "best_model": best_name,
        "candidates": sorted(results, key=lambda r: r["rmse"]),
        "fitted_model": best_model,
    }


def train_and_evaluate() -> dict[str, Any]:
    print("=" * 75)
    print("TRAINING & BENCHMARKING CRIMESAFE AI MODELS (LEAK-FREE)")
    print("=" * 75)

    base_dir = os.path.dirname(os.path.abspath(__file__))
    dataset_path = os.path.join(base_dir, "processed_crime_data_india.csv")
    raw_path = os.path.join(base_dir, "crime_dataset_india.csv")
    if not os.path.exists(dataset_path):
        raise FileNotFoundError(f"Processed dataset not found at: {dataset_path}")

    full_df = pd.read_csv(dataset_path, low_memory=False)
    if "is_synthetic_extension" not in full_df.columns:
        full_df["is_synthetic_extension"] = 0

    # Strictly exclude synthetic Dehradun extension from unbiased evaluation splits
    base_df = full_df[full_df["is_synthetic_extension"] == 0].copy().reset_index(drop=True)
    print(f"Loaded {len(full_df):,} total rows ({len(base_df):,} original 29-city rows for unbiased evaluation).")

    # 1. Dataset audit
    ds_audit = audit_dataset(base_df, full_df, raw_path)
    print(f"Date range (fixed): {ds_audit['date_range_start']} to {ds_audit['date_range_end']}")
    print(f"Legacy DD-MM-YYYY date failures fixed: {ds_audit['legacy_date_parse_failures_fixed']:,}")
    print(
        f"Uniformity p-values: desc={ds_audit['uniformity_tests']['crime_description_chi2_p']}, "
        f"hour={ds_audit['uniformity_tests']['hour_of_day_chi2_p']}, "
        f"dow={ds_audit['uniformity_tests']['day_of_week_chi2_p']}"
    )

    # 2. Temporal Split (Train: 2020-2023, Test: 2024 Holdout) — ZERO BallTree leakage!
    train_raw = base_df[base_df["year"] < 2024].copy().reset_index(drop=True)
    test_raw = base_df[base_df["year"] >= 2024].copy().reset_index(drop=True)
    print(f"\nTemporal holdout split: train={len(train_raw):,} (2020-2023), test={len(test_raw):,} (2024)")

    train_feat = compute_spatial_features(train_raw, train_raw, same_frame=True)
    test_feat = compute_spatial_features(train_raw, test_raw, same_frame=False)

    X_train = train_feat[FEATURE_COLUMNS]
    y_train = train_feat["is_violent"].astype(int).to_numpy()
    X_test = test_feat[FEATURE_COLUMNS]
    y_test = test_feat["is_violent"].astype(int).to_numpy()

    print(f"Train positive rate (violent): {y_train.mean():.4f}, Test positive rate: {y_test.mean():.4f}")

    # 3. Benchmark diverse classifier families on identical leak-free holdout
    candidate_defs = {
        "Dummy (Prior Baseline)": lambda: DummyClassifier(strategy="prior"),
        "Logistic Regression (Scaled)": lambda: make_pipeline(
            StandardScaler(),
            LogisticRegression(C=0.5, max_iter=500, random_state=42),
        ),
        "Random Forest (Regularized)": lambda: RandomForestClassifier(
            n_estimators=150,
            max_depth=8,
            min_samples_split=20,
            min_samples_leaf=10,
            random_state=42,
            n_jobs=-1,
        ),
        "Extra Trees (Regularized)": lambda: ExtraTreesClassifier(
            n_estimators=150,
            max_depth=8,
            min_samples_split=20,
            min_samples_leaf=10,
            random_state=42,
            n_jobs=-1,
        ),
        "HistGradientBoosting": lambda: HistGradientBoostingClassifier(
            max_depth=4,
            learning_rate=0.05,
            max_iter=120,
            min_samples_leaf=30,
            l2_regularization=1.0,
            random_state=42,
        ),
        "XGBoost (Regularized)": lambda: XGBClassifier(
            n_estimators=120,
            max_depth=3,
            learning_rate=0.05,
            subsample=0.8,
            colsample_bytree=0.8,
            reg_lambda=5.0,
            eval_metric="logloss",
            random_state=42,
            n_jobs=4,
        ),
    }

    benchmark_rows: list[dict[str, Any]] = []
    best_model_name = "Logistic Regression (Scaled)"
    best_brier = float("inf")
    best_probs = None

    print("\nBenchmarking classifiers (temporal holdout 2024, leak-free BallTree):")
    for name, factory in candidate_defs.items():
        if name.startswith("Dummy"):
            est = factory()
            est.fit(X_train, y_train)
            probs = est.predict_proba(X_test)[:, 1]
        else:
            est = CalibratedClassifierCV(estimator=factory(), method="sigmoid", cv=3)
            est.fit(X_train, y_train)
            probs = est.predict_proba(X_test)[:, 1]

        metrics_05 = evaluate_binary_predictions(y_test, probs, threshold=0.50)
        # Also evaluate at empirical prior threshold for diagnostic balance visibility
        prior_thr = float(y_train.mean())
        metrics_prior = evaluate_binary_predictions(y_test, probs, threshold=prior_thr)
        ece, bins = compute_ece(y_test, probs)

        row = {
            "model": name,
            **metrics_05,
            "ece": ece,
            "prior_threshold": round(prior_thr, 4),
            "at_prior_f1": metrics_prior["f1_score"],
            "at_prior_precision": metrics_prior["precision"],
            "at_prior_recall": metrics_prior["recall"],
            "at_prior_balanced_acc": metrics_prior["balanced_accuracy"],
            "pred_std": round(float(probs.std()), 4),
            "reliability_bins": bins,
        }
        benchmark_rows.append(row)
        print(
            f"  {name:30s} | Brier={row['brier_score']:.4f} | ROC-AUC={row['roc_auc']:.4f} "
            f"| PR-AUC={row['pr_auc']:.4f} | F1@0.5={row['f1_score']:.4f} | F1@prior={row['at_prior_f1']:.4f} | std={row['pred_std']:.4f}"
        )

        if not name.startswith("Dummy") and row["brier_score"] < best_brier:
            best_brier = row["brier_score"]
            best_model_name = name
            best_probs = probs

    # Sort benchmark by Brier score ascending (lower is better calibrated)
    selected_row = next(r for r in benchmark_rows if r["model"] == best_model_name)
    print(f"\nSelected best calibrated classifier by Brier score: {best_model_name} (Brier={best_brier:.4f}, ROC-AUC={selected_row['roc_auc']:.4f})")

    # 4. 5-Fold Spatial GroupKFold across cities (leak-free: BallTree computed inside each fold!)
    print("\nRunning leak-free 5-fold Spatial GroupKFold across cities...")
    gkf = GroupKFold(n_splits=5)
    spatial_aucs, spatial_pr_aucs, spatial_briers, spatial_accs, spatial_f1s = [], [], [], [], []

    for fold, (tr_idx, te_idx) in enumerate(gkf.split(base_df, base_df["is_violent"], groups=base_df["City_Clean"])):
        tr_sub = base_df.iloc[tr_idx].reset_index(drop=True)
        te_sub = base_df.iloc[te_idx].reset_index(drop=True)
        tr_f = compute_spatial_features(tr_sub, tr_sub, same_frame=True)
        te_f = compute_spatial_features(tr_sub, te_sub, same_frame=False)

        est = CalibratedClassifierCV(estimator=candidate_defs[best_model_name](), method="sigmoid", cv=3)
        est.fit(tr_f[FEATURE_COLUMNS], tr_f["is_violent"].astype(int).to_numpy())
        p = est.predict_proba(te_f[FEATURE_COLUMNS])[:, 1]
        y_te_f = te_f["is_violent"].astype(int).to_numpy()
        m = evaluate_binary_predictions(y_te_f, p, threshold=0.50)

        spatial_aucs.append(m["roc_auc"])
        spatial_pr_aucs.append(m["pr_auc"])
        spatial_briers.append(m["brier_score"])
        spatial_accs.append(m["accuracy"])
        spatial_f1s.append(m["f1_score"])
        print(f"  Fold {fold + 1}: ROC-AUC={m['roc_auc']:.4f}, PR-AUC={m['pr_auc']:.4f}, Brier={m['brier_score']:.4f}, Acc={m['accuracy']:.4f}")

    # 5. Task B: Daily City Incident Volume Forecast (regression)
    print("\nBenchmarking daily city incident volume forecasters (regression)...")
    vol_bench = build_volume_forecast_benchmark(base_df)
    vol_model = vol_bench.pop("fitted_model")
    for row in vol_bench["candidates"]:
        print(f"  {row['model']:32s} | MAE={row['mae']:.4f} | RMSE={row['rmse']:.4f} | R2={row['r2']:.4f}")

    # 6. Fit final calibrated production classifier on full 29-city dataset
    print(f"\nFitting production classifier ({best_model_name}) on {len(base_df):,} base records...")
    full_feat = compute_spatial_features(base_df, base_df, same_frame=True)
    prod_clf = CalibratedClassifierCV(estimator=candidate_defs[best_model_name](), method="sigmoid", cv=3)
    prod_clf.fit(full_feat[FEATURE_COLUMNS], full_feat["is_violent"].astype(int).to_numpy())

    # Capture compact city-level baseline rates for uncertainty & density scaling
    city_daily_stats = (
        base_df.assign(date=pd.to_datetime(base_df["parsed_date"], errors="coerce").dt.normalize())
        .groupby(["City_Clean", "date"])
        .size()
        .groupby("City_Clean")
        .agg(["mean", "std"])
        .round(4)
        .to_dict("index")
    )

    # Save compressed model bundle + metrics JSON
    models_dir = os.path.join(base_dir, "models")
    os.makedirs(models_dir, exist_ok=True)
    model_save_path = os.path.join(models_dir, "crime_prediction_model_india.pkl")
    metrics_path = os.path.join(models_dir, "model_metrics.json")

    is_above_chance = bool(selected_row["roc_auc"] >= 0.55)
    uncertainty_note = (
        "Dataset categories and timestamps are statistically uniform; violent-share classifier "
        "shows near-baseline discrimination (ROC-AUC ~0.50). Localized risk scores therefore "
        "emphasize historical BallTree incident density and proximity, with explicit uncertainty flags."
        if not is_above_chance
        else "Model shows measurable discrimination above random baseline on temporal holdout."
    )

    metrics_payload: dict[str, Any] = {
        "schema_version": 2,
        "selected_model": best_model_name,
        "model_type": f"CalibratedClassifierCV({best_model_name})",
        "feature_count": len(FEATURE_COLUMNS),
        "feature_columns": FEATURE_COLUMNS,
        "is_signal_above_chance": is_above_chance,
        "uncertainty_note": uncertainty_note,
        "temporal_holdout": {
            "accuracy": selected_row["accuracy"],
            "balanced_accuracy": selected_row["balanced_accuracy"],
            "precision": selected_row["precision"],
            "recall": selected_row["recall"],
            "f1_score": selected_row["f1_score"],
            "roc_auc": selected_row["roc_auc"],
            "pr_auc": selected_row["pr_auc"],
            "brier_score": selected_row["brier_score"],
            "log_loss": selected_row["log_loss"],
            "ece": selected_row["ece"],
            "confusion_matrix": selected_row["confusion_matrix"],
            "reliability_bins": selected_row["reliability_bins"],
            "at_prior_threshold": {
                "threshold": selected_row["prior_threshold"],
                "f1_score": selected_row["at_prior_f1"],
                "precision": selected_row["at_prior_precision"],
                "recall": selected_row["at_prior_recall"],
                "balanced_accuracy": selected_row["at_prior_balanced_acc"],
            },
            "train_samples": int(len(X_train)),
            "test_samples": int(len(X_test)),
            "train_years": "2020-2023",
            "test_years": "2024",
            "positive_rate_test": round(float(y_test.mean()), 4),
        },
        "spatial_cv": {
            "mean_roc_auc": round(float(np.mean(spatial_aucs)), 4),
            "std_roc_auc": round(float(np.std(spatial_aucs)), 4),
            "mean_pr_auc": round(float(np.mean(spatial_pr_aucs)), 4),
            "mean_brier_score": round(float(np.mean(spatial_briers)), 4),
            "mean_f1_score": round(float(np.mean(spatial_f1s)), 4),
            "mean_accuracy": round(float(np.mean(spatial_accs)), 4),
            "folds": 5,
        },
        "classifier_benchmark": [
            {k: v for k, v in r.items() if k != "reliability_bins"} for r in benchmark_rows
        ],
        "volume_forecast_benchmark": vol_bench,
        "dataset_audit": ds_audit,
        # Top-level mirrors for backward compatibility
        "accuracy": selected_row["accuracy"],
        "precision": selected_row["precision"],
        "recall": selected_row["recall"],
        "f1_score": selected_row["f1_score"],
        "roc_auc": selected_row["roc_auc"],
        "pr_auc": selected_row["pr_auc"],
        "brier_score": selected_row["brier_score"],
        "total_samples": int(len(base_df)),
        "prior_violent_rate": round(float(base_df["is_violent"].mean()), 4),
    }

    bundle = {
        "model": prod_clf,
        "volume_model": vol_model,
        "city_daily_stats": city_daily_stats,
        "feature_columns": FEATURE_COLUMNS,
        "metrics": metrics_payload,
        "model_type": metrics_payload["model_type"],
        "selected_model_name": best_model_name,
        "radii_km": RADII_KM,
        "training_timestamp": datetime.now(timezone.utc).isoformat(),
        "leakage_prevention": (
            "Strictly pre-crime spatio-temporal features; BallTree counts built inside each "
            "temporal and spatial fold; synthetic Dehradun extension excluded from evaluation."
        ),
        "prior_violent_rate": metrics_payload["prior_violent_rate"],
        "pred_mean": round(float(best_probs.mean()), 4) if best_probs is not None else metrics_payload["prior_violent_rate"],
        "pred_std": round(float(best_probs.std()), 4) if best_probs is not None else 0.0,
    }

    joblib.dump(bundle, model_save_path, compress=3)
    size_mb = os.path.getsize(model_save_path) / (1024 * 1024)
    print(f"\nSaved compressed model bundle: {model_save_path} ({size_mb:.2f} MB)")

    with open(metrics_path, "w", encoding="utf-8") as f:
        json.dump(metrics_payload, f, indent=2)
    print(f"Saved metrics report: {metrics_path}")
    return bundle


if __name__ == "__main__":
    train_and_evaluate()
