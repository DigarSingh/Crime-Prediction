"""
Advanced Leak-Free Hybrid Ensemble Learning Architecture for Official NCRB Data.

Benchmarks diverse, complementary model families across THREE tasks on the
cleaned official NCRB District Crime Panel (2017-2022, 4,408 district-year rows):
  - Task 1: Next-Year District Total Crime Volume (Regression, log1p scale)
  - Task 2: District 3-Class Risk Tier (Low / Medium / High from train tertiles)
  - Task 3: Binary High-Risk District Detector (top 25% of training volume)

Validation Strategy (strictly causal — prevents panel memorization & leakage):
  - Expanding-Window Temporal CV strictly inside 2018-2021:
      Fold 1: train [2018]             -> val [2019]
      Fold 2: train [2018, 2019]       -> val [2020]
      Fold 3: train [2018, 2019, 2020] -> val [2021]
    Why? Random StratifiedKFold leaks the same district across years (memorizing
    entity fingerprints and COVID-year shocks), over-weighting deep boosting trees
    and under-estimating forward prediction intervals.
  - Note: Temporal OOF covers 2019, 2020, and 2021 strictly out-of-sample in time.
  - Untouched Test Set: 2022 (n=733 districts) — evaluated once after selection.

Ensemble Strategies Compared:
  1. Strongest Individual Model (tuned via Temporal CV inside 2018-2021)
  2. Equal Soft Voting / Simple Mean
  3. OOF-Optimized Weighted Voting (SLSQP simplex minimizing Temporal OOF RMSE / log-loss)
  4. OOF Stacking Meta-Learner (RidgeCV / LogisticRegression on Temporal OOF predictions)
  5. Temporal Holdout Blending (base fit 2018-2020 -> weights fit strictly on post-COVID 2021)

Auto-selection Rule: Retains the strongest individual model if no ensemble beats
it on the Temporal OOF validation objective (RMSE_log or multi-class log-loss).
Also prunes zero-weight models when serializing (when safe for active breakdowns)
and benchmarks cold-load time + single/batch inference latency.
"""

from __future__ import annotations

import json
import math
import sys
import time
import warnings
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from scipy.optimize import minimize
from sklearn.base import clone
from sklearn.dummy import DummyClassifier
from sklearn.ensemble import (
    ExtraTreesClassifier,
    ExtraTreesRegressor,
    HistGradientBoostingClassifier,
    HistGradientBoostingRegressor,
    RandomForestClassifier,
    RandomForestRegressor,
)
from sklearn.isotonic import IsotonicRegression
from sklearn.linear_model import (
    BayesianRidge,
    HuberRegressor,
    LogisticRegression,
    RidgeCV,
)
from sklearn.metrics import (
    accuracy_score,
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
from sklearn.model_selection import RandomizedSearchCV
from sklearn.neural_network import MLPClassifier, MLPRegressor
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import RobustScaler, StandardScaler
from xgboost import XGBClassifier, XGBRegressor

warnings.filterwarnings("ignore", category=UserWarning)
warnings.filterwarnings("ignore", message=".*sklearn.utils.parallel.delayed.*")
if sys.stdout and hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
MODELS_DIR = BASE_DIR / "models"
RANDOM_STATE = 42

# Strictly causal, scale-meaningful numeric features (drops arbitrary integer state_code
# so linear/MLP/tree models generalize across states rather than memorizing IDs).
FEATURE_COLS = [
    "lag1_log_total",
    "lag2_log_total",
    "lag3_log_total",
    "mean_prev_log_total",
    "std_prev_log_total",
    "ema_prev_log_total",
    "yoy_log_diff",
    "lag1_vs_mean_log",
    "lag1_log_violent",
    "lag1_log_women",
    "lag1_log_cyber",
    "lag1_log_property",
    "lag1_log_other",
    "violent_share_lag1",
    "women_share_lag1",
    "cyber_share_lag1",
    "property_share_lag1",
    "other_share_lag1",
    "category_hhi_lag1",
    "lag1_n_circles",
    "is_multi_circle",
    "state_lag1_mean_log",
    "state_lag1_std_log",
    "district_vs_state_log",
    "district_state_share_lag1",
    "years_observed_prior",
]


def build_enriched_causal_features(panel: pd.DataFrame) -> pd.DataFrame:
    """Strictly causal features computed exclusively from years < t."""
    df = panel.sort_values(["state_code", "district_code", "year"]).copy()
    grp = df.groupby(["state_code", "district_code"])

    df["log_total"] = np.log1p(df["total_crimes"])
    df["log_violent"] = np.log1p(df["violent_total"])
    df["log_women"] = np.log1p(df["women_child_total"])
    df["log_cyber"] = np.log1p(df["cyber_financial_total"])
    df["log_property"] = np.log1p(df["property_total"])
    df["log_other"] = np.log1p(df["other_ipc_special_laws"])

    df["lag1_total"] = grp["total_crimes"].shift(1)
    df["lag2_total"] = grp["total_crimes"].shift(2)
    df["lag1_log_total"] = grp["log_total"].shift(1)
    df["lag2_log_total"] = grp["log_total"].shift(2).fillna(df["lag1_log_total"])
    df["lag3_log_total"] = grp["log_total"].shift(3).fillna(df["lag2_log_total"])

    df["mean_prev_log_total"] = grp["log_total"].transform(lambda s: s.shift(1).expanding(min_periods=1).mean())
    df["std_prev_log_total"] = grp["log_total"].transform(lambda s: s.shift(1).expanding(min_periods=2).std()).fillna(0.0)
    df["ema_prev_log_total"] = grp["log_total"].transform(lambda s: s.shift(1).ewm(alpha=0.65, adjust=False).mean())
    df["years_observed_prior"] = grp.cumcount()
    df["yoy_log_diff"] = (df["lag1_log_total"] - df["lag2_log_total"]).clip(-3.0, 3.0)
    df["lag1_vs_mean_log"] = (df["lag1_log_total"] - df["mean_prev_log_total"]).clip(-3.0, 3.0)

    df["lag1_log_violent"] = grp["log_violent"].shift(1)
    df["lag1_log_women"] = grp["log_women"].shift(1)
    df["lag1_log_cyber"] = grp["log_cyber"].shift(1)
    df["lag1_log_property"] = grp["log_property"].shift(1)
    df["lag1_log_other"] = grp["log_other"].shift(1)

    df["lag1_n_circles"] = grp["n_registration_circles"].shift(1).fillna(1.0)
    df["is_multi_circle"] = (df["lag1_n_circles"] > 1).astype(float)

    denom = grp["total_crimes"].shift(1).fillna(0.0) + 1.0
    df["violent_share_lag1"] = grp["violent_total"].shift(1) / denom
    df["women_share_lag1"] = grp["women_child_total"].shift(1) / denom
    df["cyber_share_lag1"] = grp["cyber_financial_total"].shift(1) / denom
    df["property_share_lag1"] = grp["property_total"].shift(1) / denom
    df["other_share_lag1"] = grp["other_ipc_special_laws"].shift(1) / denom

    df["category_hhi_lag1"] = (
        df["violent_share_lag1"] ** 2
        + df["women_share_lag1"] ** 2
        + df["cyber_share_lag1"] ** 2
        + df["property_share_lag1"] ** 2
        + df["other_share_lag1"] ** 2
    )

    state_grp = df.groupby(["state_code", "year"])["lag1_log_total"]
    df["state_lag1_mean_log"] = state_grp.transform("mean").fillna(df["lag1_log_total"])
    df["state_lag1_std_log"] = state_grp.transform("std").fillna(0.0)
    df["district_vs_state_log"] = df["lag1_log_total"] - df["state_lag1_mean_log"]
    state_lag1_sum = df.groupby(["state_code", "year"])["lag1_total"].transform("sum").fillna(0.0) + 1.0
    df["district_state_share_lag1"] = df["lag1_total"].fillna(0.0) / state_lag1_sum

    return df


def build_forecast_frame(panel: pd.DataFrame) -> pd.DataFrame:
    latest_year = int(panel["year"].max())
    stub = panel[panel["year"] == latest_year].copy()
    stub["year"] = latest_year + 1
    for col in [
        "total_crimes",
        "violent_total",
        "women_child_total",
        "cyber_financial_total",
        "property_total",
        "other_ipc_special_laws",
    ]:
        stub[col] = np.nan
    combined = pd.concat([panel, stub], ignore_index=True)
    feat = build_enriched_causal_features(combined)
    return feat[feat["year"] == latest_year + 1].copy().reset_index(drop=True)


def make_expanding_temporal_splits(years: np.ndarray) -> tuple[list[tuple[np.ndarray, np.ndarray]], np.ndarray]:
    """Strictly causal expanding-window splits: [<=2018]->2019, [<=2019]->2020, [<=2020]->2021."""
    unique_years = sorted(int(y) for y in np.unique(years))
    splits: list[tuple[np.ndarray, np.ndarray]] = []
    val_mask = np.zeros(len(years), dtype=bool)
    for vy in unique_years[1:]:
        tr_idx = np.where(years < vy)[0]
        va_idx = np.where(years == vy)[0]
        if len(tr_idx) > 0 and len(va_idx) > 0:
            splits.append((tr_idx, va_idx))
            val_mask[va_idx] = True
    return splits, val_mask


def eval_regression(y_true_raw: np.ndarray, y_pred_log: np.ndarray) -> dict[str, float]:
    y_pred_log = np.clip(y_pred_log, 0.0, 14.0)
    y_true_log = np.log1p(y_true_raw)
    y_pred_raw = np.maximum(0.0, np.expm1(y_pred_log))
    rel_err = np.abs(y_pred_raw - y_true_raw) / np.maximum(y_true_raw, 10.0)
    return {
        "r2_log": round(float(r2_score(y_true_log, y_pred_log)), 4),
        "r2_raw": round(float(r2_score(y_true_raw, y_pred_raw)), 4),
        "mae_log": round(float(mean_absolute_error(y_true_log, y_pred_log)), 4),
        "rmse_log": round(float(np.sqrt(mean_squared_error(y_true_log, y_pred_log))), 4),
        "mae_raw": round(float(mean_absolute_error(y_true_raw, y_pred_raw)), 1),
        "rmse_raw": round(float(np.sqrt(mean_squared_error(y_true_raw, y_pred_raw))), 1),
        "within_25pct": round(float((rel_err <= 0.25).mean()), 4),
        "within_50pct": round(float((rel_err <= 0.50).mean()), 4),
    }


def compute_multiclass_ece(y_true: np.ndarray, proba: np.ndarray, n_bins: int = 10) -> float:
    conf = proba.max(axis=1)
    pred = proba.argmax(axis=1)
    correct = (pred == y_true).astype(float)
    bins = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    n = len(y_true)
    for i in range(n_bins):
        mask = (conf >= bins[i]) & (conf <= bins[i + 1] if i == n_bins - 1 else conf < bins[i + 1])
        cnt = int(mask.sum())
        if cnt > 0:
            ece += (cnt / n) * abs(float(correct[mask].mean()) - float(conf[mask].mean()))
    return round(float(ece), 4)


def compute_multiclass_brier(y_true: np.ndarray, proba: np.ndarray, n_classes: int = 3) -> float:
    one_hot = np.eye(n_classes)[y_true]
    return round(float(np.mean(np.sum((proba - one_hot) ** 2, axis=1))), 4)


def compute_binary_ece(y_true: np.ndarray, prob_pos: np.ndarray, n_bins: int = 10) -> float:
    bins = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    n = len(y_true)
    for i in range(n_bins):
        mask = (prob_pos >= bins[i]) & (prob_pos <= bins[i + 1] if i == n_bins - 1 else prob_pos < bins[i + 1])
        cnt = int(mask.sum())
        if cnt > 0:
            ece += (cnt / n) * abs(float(y_true[mask].mean()) - float(prob_pos[mask].mean()))
    return round(float(ece), 4)


def eval_multiclass(y_true: np.ndarray, proba: np.ndarray) -> dict[str, Any]:
    proba = np.clip(proba, 1e-6, 1.0)
    proba = proba / proba.sum(axis=1, keepdims=True)
    pred = proba.argmax(axis=1)
    return {
        "accuracy": round(float(accuracy_score(y_true, pred)), 4),
        "balanced_accuracy": round(float(balanced_accuracy_score(y_true, pred)), 4),
        "macro_f1": round(float(f1_score(y_true, pred, average="macro")), 4),
        "weighted_f1": round(float(f1_score(y_true, pred, average="weighted")), 4),
        "log_loss": round(float(log_loss(y_true, proba, labels=[0, 1, 2])), 4),
        "brier": compute_multiclass_brier(y_true, proba, n_classes=3),
        "ece": compute_multiclass_ece(y_true, proba),
        "roc_auc_ovr": round(float(roc_auc_score(y_true, proba, multi_class="ovr")), 4),
    }


def optimize_regression_weights(oof_matrix: np.ndarray, y_true: np.ndarray, l2_reg: float = 0.002) -> np.ndarray:
    """SLSQP simplex weights (w>=0, sum=1) minimizing OOF RMSE with light entropy/L2 diversity penalty."""
    k = oof_matrix.shape[1]
    w0 = np.full(k, 1.0 / k)

    def obj(w: np.ndarray) -> float:
        pred = oof_matrix @ w
        rmse = float(np.sqrt(np.mean((pred - y_true) ** 2)))
        return rmse + l2_reg * float(np.sum((w - w0) ** 2))

    res = minimize(
        obj,
        w0,
        method="SLSQP",
        bounds=[(0.0, 1.0)] * k,
        constraints=[{"type": "eq", "fun": lambda w: np.sum(w) - 1.0}],
    )
    w = np.clip(res.x, 0.0, 1.0)
    return w / w.sum()


def optimize_classification_weights(
    oof_probas: list[np.ndarray], y_true: np.ndarray, n_classes: int, l2_reg: float = 0.003
) -> np.ndarray:
    """SLSQP simplex weights minimizing temporal OOF multi-class log-loss."""
    k = len(oof_probas)
    w0 = np.full(k, 1.0 / k)
    labels = list(range(n_classes))

    def obj(w: np.ndarray) -> float:
        blend = np.zeros_like(oof_probas[0])
        for wi, pi in zip(w, oof_probas):
            blend += wi * pi
        blend = np.clip(blend, 1e-6, 1.0)
        blend = blend / blend.sum(axis=1, keepdims=True)
        return float(log_loss(y_true, blend, labels=labels)) + l2_reg * float(np.sum((w - w0) ** 2))

    res = minimize(
        obj,
        w0,
        method="SLSQP",
        bounds=[(0.0, 1.0)] * k,
        constraints=[{"type": "eq", "fun": lambda w: np.sum(w) - 1.0}],
    )
    w = np.clip(res.x, 0.0, 1.0)
    return w / w.sum()


class ProbabilityCalibrator:
    """Leak-free post-hoc probability calibrator (temperature scaling or isotonic per class)."""

    def __init__(self, method: str = "temperature") -> None:
        self.method = method
        self.temperature = 1.0
        self.iso_models: list[IsotonicRegression] = []

    def fit(self, proba: np.ndarray, y_true: np.ndarray) -> "ProbabilityCalibrator":
        proba = np.clip(proba, 1e-6, 1.0)
        proba = proba / proba.sum(axis=1, keepdims=True)
        n_classes = proba.shape[1]
        if self.method == "temperature":
            log_p = np.log(proba)
            labels = list(range(n_classes))

            def obj(t_arr: np.ndarray) -> float:
                t = float(t_arr[0])
                scaled = log_p / t
                scaled -= scaled.max(axis=1, keepdims=True)
                exp_s = np.exp(scaled)
                p_cal = exp_s / exp_s.sum(axis=1, keepdims=True)
                return float(log_loss(y_true, np.clip(p_cal, 1e-6, 1.0), labels=labels))

            res = minimize(obj, [1.0], bounds=[(0.25, 4.0)], method="L-BFGS-B")
            self.temperature = float(res.x[0])
        elif self.method == "isotonic":
            self.iso_models = []
            for c in range(n_classes):
                iso = IsotonicRegression(y_min=1e-4, y_max=1.0 - 1e-4, out_of_bounds="clip")
                iso.fit(proba[:, c], (y_true == c).astype(float))
                self.iso_models.append(iso)
        return self

    def transform(self, proba: np.ndarray) -> np.ndarray:
        proba = np.clip(proba, 1e-6, 1.0)
        proba = proba / proba.sum(axis=1, keepdims=True)
        if self.method == "temperature":
            scaled = np.log(proba) / max(0.05, self.temperature)
            scaled -= scaled.max(axis=1, keepdims=True)
            exp_s = np.exp(scaled)
            return exp_s / exp_s.sum(axis=1, keepdims=True)
        if self.method == "isotonic" and self.iso_models:
            out = np.column_stack([m.transform(proba[:, c]) for c, m in enumerate(self.iso_models)])
            out = np.clip(out, 1e-6, 1.0)
            return out / out.sum(axis=1, keepdims=True)
        return proba


def build_tuned_regressors(
    X_tr: np.ndarray, y_tr: np.ndarray, temporal_splits: list[tuple[np.ndarray, np.ndarray]]
) -> dict[str, Any]:
    """Tune 7 diverse regression learners strictly via Expanding-Window Temporal CV."""
    print("  Tuning base regressors via Expanding-Window Temporal CV (2019, 2020, 2021)...")
    tuned: dict[str, Any] = {}

    tuned["Ridge"] = make_pipeline(RobustScaler(), RidgeCV(alphas=np.logspace(-1, 4, 21))).fit(X_tr, y_tr)
    tuned["BayesianRidge"] = make_pipeline(RobustScaler(), BayesianRidge()).fit(X_tr, y_tr)
    tuned["Huber"] = make_pipeline(RobustScaler(), HuberRegressor(alpha=2.0, max_iter=800, epsilon=1.35)).fit(X_tr, y_tr)

    rf_search = RandomizedSearchCV(
        RandomForestRegressor(random_state=RANDOM_STATE, n_jobs=1),
        param_distributions={
            "n_estimators": [160, 240],
            "max_depth": [8, 12, 16],
            "min_samples_leaf": [2, 4, 6],
            "max_features": ["sqrt", 0.65, 0.85],
        },
        n_iter=8,
        scoring="neg_root_mean_squared_error",
        cv=temporal_splits,
        random_state=RANDOM_STATE,
        n_jobs=-1,
    )
    rf_search.fit(X_tr, y_tr)
    tuned["RandomForest"] = rf_search.best_estimator_

    et_search = RandomizedSearchCV(
        ExtraTreesRegressor(random_state=RANDOM_STATE, n_jobs=1),
        param_distributions={
            "n_estimators": [160, 240],
            "max_depth": [10, 14, 18],
            "min_samples_leaf": [2, 3, 5],
            "max_features": ["sqrt", 0.7, 0.9],
        },
        n_iter=8,
        scoring="neg_root_mean_squared_error",
        cv=temporal_splits,
        random_state=RANDOM_STATE,
        n_jobs=-1,
    )
    et_search.fit(X_tr, y_tr)
    tuned["ExtraTrees"] = et_search.best_estimator_

    hgb_search = RandomizedSearchCV(
        HistGradientBoostingRegressor(random_state=RANDOM_STATE),
        param_distributions={
            "max_depth": [2, 3, 4],
            "learning_rate": [0.025, 0.04, 0.06],
            "max_iter": [140, 220, 300],
            "min_samples_leaf": [15, 25, 40],
            "l2_regularization": [1.0, 4.0, 12.0],
        },
        n_iter=10,
        scoring="neg_root_mean_squared_error",
        cv=temporal_splits,
        random_state=RANDOM_STATE,
        n_jobs=-1,
    )
    hgb_search.fit(X_tr, y_tr)
    tuned["HistGB"] = hgb_search.best_estimator_

    xgb_search = RandomizedSearchCV(
        XGBRegressor(random_state=RANDOM_STATE, n_jobs=1, verbosity=0),
        param_distributions={
            "n_estimators": [150, 220, 300],
            "max_depth": [2, 3, 4],
            "learning_rate": [0.02, 0.035, 0.05],
            "subsample": [0.75, 0.85, 0.95],
            "colsample_bytree": [0.65, 0.8, 1.0],
            "reg_lambda": [2.0, 6.0, 15.0],
            "reg_alpha": [0.2, 0.8, 2.0],
        },
        n_iter=10,
        scoring="neg_root_mean_squared_error",
        cv=temporal_splits,
        random_state=RANDOM_STATE,
        n_jobs=-1,
    )
    xgb_search.fit(X_tr, y_tr)
    tuned["XGBoost"] = xgb_search.best_estimator_

    # Strongly regularized MLP with RobustScaler (prevents unbounded extrapolation)
    tuned["MLP"] = make_pipeline(
        StandardScaler(),
        MLPRegressor(
            hidden_layer_sizes=(32, 16),
            alpha=2.5,
            learning_rate_init=0.004,
            max_iter=500,
            early_stopping=True,
            validation_fraction=0.15,
            random_state=RANDOM_STATE,
        ),
    ).fit(X_tr, y_tr)

    return tuned


def build_tuned_classifiers(
    X_tr: np.ndarray, y_tr: np.ndarray, temporal_splits: list[tuple[np.ndarray, np.ndarray]]
) -> dict[str, Any]:
    """Tune 6 diverse classification learners strictly via Expanding-Window Temporal CV."""
    print("  Tuning base classifiers via Expanding-Window Temporal CV (2019, 2020, 2021)...")
    tuned: dict[str, Any] = {}

    lr_search = RandomizedSearchCV(
        make_pipeline(StandardScaler(), LogisticRegression(max_iter=1000, random_state=RANDOM_STATE)),
        param_distributions={"logisticregression__C": [0.05, 0.15, 0.5, 1.5, 5.0]},
        n_iter=5,
        scoring="neg_log_loss",
        cv=temporal_splits,
        random_state=RANDOM_STATE,
        n_jobs=-1,
    )
    lr_search.fit(X_tr, y_tr)
    tuned["LogisticReg"] = lr_search.best_estimator_

    rf_search = RandomizedSearchCV(
        RandomForestClassifier(random_state=RANDOM_STATE, n_jobs=1),
        param_distributions={
            "n_estimators": [160, 240],
            "max_depth": [8, 12, 16],
            "min_samples_leaf": [3, 5, 8],
            "max_features": ["sqrt", 0.6],
        },
        n_iter=8,
        scoring="neg_log_loss",
        cv=temporal_splits,
        random_state=RANDOM_STATE,
        n_jobs=-1,
    )
    rf_search.fit(X_tr, y_tr)
    tuned["RandomForest"] = rf_search.best_estimator_

    et_search = RandomizedSearchCV(
        ExtraTreesClassifier(random_state=RANDOM_STATE, n_jobs=1),
        param_distributions={
            "n_estimators": [160, 240],
            "max_depth": [10, 14, 18],
            "min_samples_leaf": [3, 5, 7],
            "max_features": ["sqrt", 0.65],
        },
        n_iter=8,
        scoring="neg_log_loss",
        cv=temporal_splits,
        random_state=RANDOM_STATE,
        n_jobs=-1,
    )
    et_search.fit(X_tr, y_tr)
    tuned["ExtraTrees"] = et_search.best_estimator_

    hgb_search = RandomizedSearchCV(
        HistGradientBoostingClassifier(random_state=RANDOM_STATE),
        param_distributions={
            "max_depth": [2, 3, 4],
            "learning_rate": [0.025, 0.04, 0.06],
            "max_iter": [120, 200, 280],
            "min_samples_leaf": [20, 30, 45],
            "l2_regularization": [1.0, 4.0, 10.0],
        },
        n_iter=10,
        scoring="neg_log_loss",
        cv=temporal_splits,
        random_state=RANDOM_STATE,
        n_jobs=-1,
    )
    hgb_search.fit(X_tr, y_tr)
    tuned["HistGB"] = hgb_search.best_estimator_

    xgb_search = RandomizedSearchCV(
        XGBClassifier(random_state=RANDOM_STATE, eval_metric="mlogloss", n_jobs=1, verbosity=0),
        param_distributions={
            "n_estimators": [140, 200, 280],
            "max_depth": [2, 3, 4],
            "learning_rate": [0.02, 0.035, 0.05],
            "subsample": [0.75, 0.85, 0.95],
            "colsample_bytree": [0.65, 0.8, 1.0],
            "reg_lambda": [2.0, 6.0, 12.0],
        },
        n_iter=10,
        scoring="neg_log_loss",
        cv=temporal_splits,
        random_state=RANDOM_STATE,
        n_jobs=-1,
    )
    xgb_search.fit(X_tr, y_tr)
    tuned["XGBoost"] = xgb_search.best_estimator_

    tuned["MLP"] = make_pipeline(
        StandardScaler(),
        MLPClassifier(
            hidden_layer_sizes=(32, 16),
            alpha=1.5,
            learning_rate_init=0.004,
            max_iter=500,
            early_stopping=True,
            validation_fraction=0.15,
            random_state=RANDOM_STATE,
        ),
    ).fit(X_tr, y_tr)

    return tuned


def _safe_reg_predict(model: Any, X: np.ndarray) -> np.ndarray:
    return np.clip(np.asarray(model.predict(X), dtype=np.float64), 0.0, 14.0)


def _leave_one_year_out_splits(years: np.ndarray) -> list[tuple[np.ndarray, np.ndarray]]:
    """Splits for evaluating meta-learners & calibrators honestly across temporal OOF years."""
    uniq = sorted(int(y) for y in np.unique(years))
    return [(np.where(years != y)[0], np.where(years == y)[0]) for y in uniq]


def run_regression_pipeline(train_df: pd.DataFrame, test_df: pd.DataFrame) -> dict[str, Any]:
    print("\n" + "=" * 78)
    print("TASK 1 — HYBRID ENSEMBLE REGRESSION (Temporal Expanding-Window CV -> 2022)")
    print("=" * 78)

    X_tr = train_df[FEATURE_COLS].to_numpy(dtype=np.float64)
    y_tr_log = train_df["log_total"].to_numpy(dtype=np.float64)
    X_te = test_df[FEATURE_COLS].to_numpy(dtype=np.float64)
    y_te_raw = test_df["total_crimes"].to_numpy(dtype=np.float64)
    years_tr = train_df["year"].to_numpy()

    temporal_splits, oof_mask = make_expanding_temporal_splits(years_tr)
    y_oof = y_tr_log[oof_mask]
    years_oof = years_tr[oof_mask]
    oof_loyo = _leave_one_year_out_splits(years_oof)

    base_models = build_tuned_regressors(X_tr, y_tr_log, temporal_splits)
    names = list(base_models.keys())

    # Strictly future-temporal OOF matrix (rows = 2019, 2020, 2021)
    oof_full = np.zeros((len(X_tr), len(names)), dtype=np.float64)
    test_mat = np.zeros((len(X_te), len(names)), dtype=np.float64)
    indiv_rows: list[dict[str, Any]] = []
    best_indiv_name, best_indiv_oof_rmse = "", float("inf")

    for j, name in enumerate(names):
        proto = base_models[name]
        for tr_i, va_i in temporal_splits:
            m = clone(proto)
            m.fit(X_tr[tr_i], y_tr_log[tr_i])
            oof_full[va_i, j] = _safe_reg_predict(m, X_tr[va_i])
        fitted_full = clone(proto).fit(X_tr, y_tr_log)
        base_models[name] = fitted_full
        test_mat[:, j] = _safe_reg_predict(fitted_full, X_te)

        oof_rmse = float(np.sqrt(mean_squared_error(y_oof, oof_full[oof_mask, j])))
        t_m = eval_regression(y_te_raw, test_mat[:, j])
        indiv_rows.append({"name": name, "kind": "individual", "oof_rmse_log": round(oof_rmse, 4), **t_m})
        if oof_rmse < best_indiv_oof_rmse:
            best_indiv_oof_rmse = oof_rmse
            best_indiv_name = name

    oof = oof_full[oof_mask]

    # Per-year temporal RMSE diagnostic (shows COVID 2020 shock transparently)
    per_year_diag: dict[str, dict[str, float]] = {}
    for vy in sorted(int(y) for y in np.unique(years_oof)):
        ym = years_oof == vy
        per_year_diag[str(vy)] = {
            name: round(float(np.sqrt(mean_squared_error(y_oof[ym], oof[ym, j]))), 4)
            for j, name in enumerate(names)
        }

    # Naive Persistence baseline
    pers_oof_rmse = float(np.sqrt(mean_squared_error(y_oof, train_df["lag1_log_total"].to_numpy()[oof_mask])))
    pers_test = eval_regression(y_te_raw, test_df["lag1_log_total"].to_numpy())
    indiv_rows.append(
        {"name": "Naive Persistence (lag_1)", "kind": "baseline", "oof_rmse_log": round(pers_oof_rmse, 4), **pers_test}
    )

    # Residual diversity matrix on temporal OOF
    resid = oof - y_oof[:, None]
    resid_corr = np.corrcoef(resid.T)
    diversity_matrix = {
        "models": names,
        "residual_corr": [[round(float(v), 3) for v in row] for row in resid_corr],
    }

    # Drop chronically unstable models (OOF RMSE worse than Naive Persistence) from voting/stacking
    stable_idx = [j for j, name in enumerate(names) if float(np.sqrt(mean_squared_error(y_oof, oof[:, j]))) < pers_oof_rmse]
    if len(stable_idx) < 2:
        stable_idx = sorted(
            range(len(names)),
            key=lambda j: float(np.sqrt(mean_squared_error(y_oof, oof[:, j]))),
        )[: min(4, len(names))]
    stable_names = [names[j] for j in stable_idx]
    oof_s = oof[:, stable_idx]
    test_s = test_mat[:, stable_idx]
    print(f"  Models beating Naive Persistence ({pers_oof_rmse:.4f}) on temporal OOF: {stable_names}")

    # (a) Equal Mean Ensemble (stable diverse subset)
    eq_oof = oof_s.mean(axis=1)
    eq_test = test_s.mean(axis=1)

    # (b) Temporal OOF-Optimized Weighted Ensemble (SLSQP simplex + light diversity L2)
    opt_w_s = optimize_regression_weights(oof_s, y_oof, l2_reg=0.002)
    opt_w = np.zeros(len(names), dtype=np.float64)
    for idx_s, w_val in zip(stable_idx, opt_w_s):
        opt_w[idx_s] = w_val
    wt_oof = oof @ opt_w
    wt_test = test_mat @ opt_w

    # (c) OOF Stacking Meta-Learner (RidgeCV evaluated Leave-One-Year-Out across 2019-2021)
    stack_meta = RidgeCV(alphas=np.logspace(-1, 4, 25)).fit(oof_s, y_oof)
    stack_oof = np.zeros(len(y_oof), dtype=np.float64)
    for tr_i, va_i in oof_loyo:
        mc = RidgeCV(alphas=np.logspace(-1, 4, 25)).fit(oof_s[tr_i], y_oof[tr_i])
        stack_oof[va_i] = np.clip(mc.predict(oof_s[va_i]), 0.0, 14.0)
    stack_test = np.clip(stack_meta.predict(test_s), 0.0, 14.0)

    # (d) Temporal Holdout Blending (base fit 2018-2020 -> weights fit strictly on 2021)
    va_21_mask = years_oof == 2021
    blend_w_s = optimize_regression_weights(oof_s[va_21_mask], y_oof[va_21_mask], l2_reg=0.003)
    blend_w = np.zeros(len(names), dtype=np.float64)
    for idx_s, w_val in zip(stable_idx, blend_w_s):
        blend_w[idx_s] = w_val
    blend_oof_21 = oof[va_21_mask] @ blend_w
    blend_oof_all = oof @ blend_w
    blend_test = test_mat @ blend_w

    strategy_rows = [
        {"name": "Equal Mean Ensemble", "kind": "ensemble_equal", "oof_rmse_log": round(float(np.sqrt(mean_squared_error(y_oof, eq_oof))), 4), **eval_regression(y_te_raw, eq_test)},
        {"name": "Weighted Ensemble (OOF SLSQP)", "kind": "ensemble_weighted", "oof_rmse_log": round(float(np.sqrt(mean_squared_error(y_oof, wt_oof))), 4), **eval_regression(y_te_raw, wt_test)},
        {"name": "Stacking Meta-Learner (RidgeCV)", "kind": "ensemble_stacking", "oof_rmse_log": round(float(np.sqrt(mean_squared_error(y_oof, stack_oof))), 4), **eval_regression(y_te_raw, stack_test)},
        {
            "name": "Temporal Blending (2021 val)",
            "kind": "ensemble_blending",
            "oof_rmse_log": round(float(np.sqrt(mean_squared_error(y_oof, blend_oof_all))), 4),
            "val_2021_rmse_log": round(float(np.sqrt(mean_squared_error(y_oof[va_21_mask], blend_oof_21))), 4),
            **eval_regression(y_te_raw, blend_test),
        },
    ]

    # Auto-select strictly by Temporal OOF RMSE_log (untouched 2022 NEVER used for selection!)
    candidates = [r for r in indiv_rows if r["kind"] == "individual"] + strategy_rows
    winner = min(candidates, key=lambda r: r["oof_rmse_log"])
    best_indiv_row = next(r for r in indiv_rows if r["name"] == best_indiv_name)
    ensemble_beat_individual = winner["kind"] != "individual"

    winner_oof_map = {
        "Equal Mean Ensemble": eq_oof,
        "Weighted Ensemble (OOF SLSQP)": wt_oof,
        "Stacking Meta-Learner (RidgeCV)": stack_oof,
        "Temporal Blending (2021 val)": blend_oof_all,
    }
    winner_test_map = {
        "Equal Mean Ensemble": eq_test,
        "Weighted Ensemble (OOF SLSQP)": wt_test,
        "Stacking Meta-Learner (RidgeCV)": stack_test,
        "Temporal Blending (2021 val)": blend_test,
    }
    w_oof_pred = winner_oof_map.get(winner["name"], oof[:, names.index(best_indiv_name)])
    w_test_pred = winner_test_map.get(winner["name"], test_mat[:, names.index(best_indiv_name)])

    # Mondrian (volume-stratified) finite-sample conformal 90% PI strictly on temporal OOF
    # Uses direct absolute log-residuals (less distorted by COVID-year model disagreement)
    # stratified by predicted volume tertile (small vs mid vs metro districts).
    oof_std = np.maximum(oof_s.std(axis=1), 0.05)
    test_std = np.maximum(test_s.std(axis=1), 0.05)
    strata_edges = np.quantile(w_oof_pred, [0.3333, 0.6667])
    oof_strata = np.digitize(w_oof_pred, bins=strata_edges)
    test_strata = np.digitize(w_test_pred, bins=strata_edges)

    # Compare global vs Mondrian coverage strictly on Leave-One-Year-Out temporal OOF
    def _conformal_q(resids: np.ndarray, alpha: float = 0.10) -> float:
        n = len(resids)
        lvl = min(1.0, math.ceil((n + 1) * (1.0 - alpha)) / max(1, n))
        return float(np.quantile(resids, lvl))

    abs_oof_err = np.abs(y_oof - w_oof_pred)
    global_q90 = _conformal_q(abs_oof_err)
    mondrian_q90 = [
        _conformal_q(abs_oof_err[oof_strata == s]) if int((oof_strata == s).sum()) >= 20 else global_q90
        for s in range(3)
    ]
    # Also compute mild disagreement-adjusted quantile as baseline reference
    norm_resid = abs_oof_err / (oof_std + 0.35)
    conformal_q90 = _conformal_q(norm_resid)

    # Evaluate untouched 2022 coverage honestly
    pi_hw_old = conformal_q90 * (test_std + 0.35)
    cov_old = float(
        ((y_te_raw >= np.expm1(np.maximum(0.0, w_test_pred - pi_hw_old))) & (y_te_raw <= np.expm1(w_test_pred + pi_hw_old))).mean()
    )
    pi_hw_mondrian = np.array([mondrian_q90[int(s)] for s in test_strata], dtype=np.float64)
    # Distribution-shift-safe Mondrian conformal band: never shrink any stratum below global_q90
    pi_hw_test = np.maximum(pi_hw_mondrian, global_q90)
    test_cov90 = float(
        ((y_te_raw >= np.expm1(np.maximum(0.0, w_test_pred - pi_hw_test))) & (y_te_raw <= np.expm1(w_test_pred + pi_hw_test))).mean()
    )
    per_stratum_cov = {
        lbl: round(
            float(
                (
                    (y_te_raw[test_strata == s] >= np.expm1(np.maximum(0.0, w_test_pred[test_strata == s] - pi_hw_test[test_strata == s])))
                    & (y_te_raw[test_strata == s] <= np.expm1(w_test_pred[test_strata == s] + pi_hw_test[test_strata == s]))
                ).mean()
            ),
            4,
        )
        for s, lbl in enumerate(["Low", "Medium", "High"])
        if int((test_strata == s).sum()) > 0
    }

    print("\n  Model / Strategy Comparison (sorted by Temporal OOF RMSE_log; Test = untouched 2022):")
    for r in sorted(indiv_rows + strategy_rows, key=lambda x: x["oof_rmse_log"]):
        flag = "  <-- SELECTED" if r["name"] == winner["name"] else ""
        print(
            f"    {r['name']:33s} | OOF_RMSE={r['oof_rmse_log']:.4f} | Test R2(log)={r['r2_log']:.4f} "
            f"| R2(raw)={r['r2_raw']:.4f} | MAE={r['mae_raw']:5.1f} | ±25%={r['within_25pct']*100:4.1f}%{flag}"
        )
    print(f"  Optimized OOF weights: { {n: round(float(w), 3) for n, w in zip(names, opt_w) if w > 0.001} }")
    print(f"  Temporal 2021 blend weights: { {n: round(float(w), 3) for n, w in zip(names, blend_w) if w > 0.001} }")
    print(
        f"  Conformal 90% PI 2022 coverage: Global={cov_old*100:.1f}% -> Mondrian={test_cov90*100:.1f}% "
        f"| Strata={per_stratum_cov} | q90={[round(x, 3) for x in mondrian_q90]}"
    )
    print(
        f"  Decision: {'ENSEMBLE SELECTED' if ensemble_beat_individual else 'RETAINED BEST INDIVIDUAL'} "
        f"({winner['name']}, delta OOF RMSE vs best individual = {winner['oof_rmse_log'] - best_indiv_row['oof_rmse_log']:+.4f})"
    )

    latency = _benchmark_reg_latency(
        base_models, names, stable_names, winner["kind"], opt_w, blend_w, stack_meta, X_te
    )

    return {
        "base_models": base_models,
        "model_names": names,
        "stable_names": stable_names,
        "opt_weights": opt_w,
        "blend_weights": blend_w,
        "stack_meta": stack_meta,
        "winner_name": winner["name"],
        "winner_kind": winner["kind"],
        "best_individual_name": best_indiv_name,
        "ensemble_beat_individual": ensemble_beat_individual,
        "conformal_q90": conformal_q90,
        "conformal_mondrian": {
            "strata_edges": [float(x) for x in strata_edges],
            "q90_by_stratum": [float(x) for x in mondrian_q90],
            "global_q90": float(global_q90),
        },
        "metrics": {
            "selected_architecture": winner["name"],
            "selected_kind": winner["kind"],
            "best_individual": best_indiv_name,
            "ensemble_beat_individual": ensemble_beat_individual,
            "delta_oof_rmse_vs_best_individual": round(float(winner["oof_rmse_log"] - best_indiv_row["oof_rmse_log"]), 4),
            "delta_test_r2_log_vs_best_individual": round(float(winner["r2_log"] - best_indiv_row["r2_log"]), 4),
            "selected_test_metrics": winner,
            "conformal_pi90_coverage_2022": round(test_cov90, 4),
            "conformal_global_coverage_2022": round(cov_old, 4),
            "conformal_mondrian_strata_coverage_2022": per_stratum_cov,
            "conformal_mondrian_q90": [round(float(x), 4) for x in mondrian_q90],
            "conformal_q90_scale": round(conformal_q90, 4),
            "stable_models": stable_names,
            "oof_weights": {n: round(float(w), 4) for n, w in zip(names, opt_w)},
            "temporal_blend_weights": {n: round(float(w), 4) for n, w in zip(names, blend_w)},
            "per_year_oof_rmse": per_year_diag,
            "comparison_table": sorted(indiv_rows + strategy_rows, key=lambda x: x["oof_rmse_log"]),
            "diversity_matrix": diversity_matrix,
            "latency": latency,
        },
    }


def run_classification_pipeline(train_df: pd.DataFrame, test_df: pd.DataFrame) -> dict[str, Any]:
    print("\n" + "=" * 78)
    print("TASK 2 — HYBRID ENSEMBLE 3-CLASS RISK-TIER CLASSIFICATION (Temporal CV -> 2022)")
    print("=" * 78)

    X_tr = train_df[FEATURE_COLS].to_numpy(dtype=np.float64)
    X_te = test_df[FEATURE_COLS].to_numpy(dtype=np.float64)
    years_tr = train_df["year"].to_numpy()

    q33, q67 = np.quantile(train_df["total_crimes"], [0.3333, 0.6667])
    y_tr = np.digitize(train_df["total_crimes"].to_numpy(), bins=[q33, q67])
    y_te = np.digitize(test_df["total_crimes"].to_numpy(), bins=[q33, q67])
    lag1_tier_te = np.digitize(test_df["lag1_total"].to_numpy(), bins=[q33, q67])

    temporal_splits, oof_mask = make_expanding_temporal_splits(years_tr)
    y_oof = y_tr[oof_mask]
    years_oof = years_tr[oof_mask]
    oof_loyo = _leave_one_year_out_splits(years_oof)

    base_models = build_tuned_classifiers(X_tr, y_tr, temporal_splits)
    names = list(base_models.keys())

    oof_probas_full = [np.zeros((len(X_tr), 3), dtype=np.float64) for _ in names]
    test_probas = [np.zeros((len(X_te), 3), dtype=np.float64) for _ in names]
    indiv_rows: list[dict[str, Any]] = []
    best_indiv_name, best_indiv_oof_ll = "", float("inf")

    for j, name in enumerate(names):
        proto = base_models[name]
        for tr_i, va_i in temporal_splits:
            m = clone(proto)
            m.fit(X_tr[tr_i], y_tr[tr_i])
            oof_probas_full[j][va_i] = m.predict_proba(X_tr[va_i])
        fitted_full = clone(proto).fit(X_tr, y_tr)
        base_models[name] = fitted_full
        test_probas[j] = fitted_full.predict_proba(X_te)

        op = np.clip(oof_probas_full[j][oof_mask], 1e-6, 1.0)
        oof_ll = float(log_loss(y_oof, op, labels=[0, 1, 2]))
        oof_acc = float(accuracy_score(y_oof, op.argmax(axis=1)))
        tm = eval_multiclass(y_te, test_probas[j])
        indiv_rows.append(
            {"name": name, "kind": "individual", "oof_log_loss": round(oof_ll, 4), "oof_accuracy": round(oof_acc, 4), **tm}
        )
        if oof_ll < best_indiv_oof_ll:
            best_indiv_oof_ll = oof_ll
            best_indiv_name = name

    oof_probas = [p[oof_mask] for p in oof_probas_full]

    # Baselines
    dummy = DummyClassifier(strategy="prior").fit(X_tr, y_tr)
    dm = eval_multiclass(y_te, dummy.predict_proba(X_te))
    indiv_rows.append({"name": "Dummy (Prior Baseline)", "kind": "baseline", "oof_log_loss": 1.0986, "oof_accuracy": 0.3333, **dm})
    indiv_rows.append(
        {
            "name": "Persistence (lag_1 tier)",
            "kind": "baseline",
            "oof_log_loss": None,
            "oof_accuracy": None,
            "accuracy": round(float(accuracy_score(y_te, lag1_tier_te)), 4),
            "balanced_accuracy": round(float(balanced_accuracy_score(y_te, lag1_tier_te)), 4),
            "macro_f1": round(float(f1_score(y_te, lag1_tier_te, average="macro")), 4),
            "weighted_f1": round(float(f1_score(y_te, lag1_tier_te, average="weighted")), 4),
            "log_loss": None,
            "brier": None,
            "ece": None,
            "roc_auc_ovr": None,
        }
    )

    preds_oof = [p.argmax(axis=1) for p in oof_probas]
    disagree = [[round(float(np.mean(preds_oof[i] != preds_oof[j])), 3) for j in range(len(names))] for i in range(len(names))]

    # (a) Equal Soft Voting
    eq_oof = np.mean(oof_probas, axis=0)
    eq_test = np.mean(test_probas, axis=0)

    # (b) Temporal OOF-Optimized Weighted Soft Voting (SLSQP minimizing log-loss)
    opt_w = optimize_classification_weights(oof_probas, y_oof, n_classes=3, l2_reg=0.003)
    wt_oof = sum(w * p for w, p in zip(opt_w, oof_probas))
    wt_test = sum(w * p for w, p in zip(opt_w, test_probas))

    # (c) OOF Stacking Meta-Learner (regularized LogisticRegression, LOYO evaluated)
    X_meta_oof = np.hstack(oof_probas)
    X_meta_te = np.hstack(test_probas)
    stack_meta = LogisticRegression(C=0.35, max_iter=1000, random_state=RANDOM_STATE).fit(X_meta_oof, y_oof)
    stack_oof = np.zeros((len(y_oof), 3), dtype=np.float64)
    for tr_i, va_i in oof_loyo:
        mc = LogisticRegression(C=0.35, max_iter=1000, random_state=RANDOM_STATE).fit(X_meta_oof[tr_i], y_oof[tr_i])
        stack_oof[va_i] = mc.predict_proba(X_meta_oof[va_i])
    stack_test = stack_meta.predict_proba(X_meta_te)

    # (d) Temporal Holdout Blending (weights fit strictly on 2021)
    va_21_mask = years_oof == 2021
    val21_probas = [p[va_21_mask] for p in oof_probas]
    blend_w = optimize_classification_weights(val21_probas, y_oof[va_21_mask], n_classes=3, l2_reg=0.004)
    blend_oof = sum(w * p for w, p in zip(blend_w, oof_probas))
    blend_test = sum(w * p for w, p in zip(blend_w, test_probas))

    strategy_rows = []
    for label, kind, o_p, t_p in [
        ("Equal Soft Voting", "ensemble_equal", eq_oof, eq_test),
        ("Weighted Soft Voting (OOF SLSQP)", "ensemble_weighted", wt_oof, wt_test),
        ("Stacking Meta-Learner (LogReg)", "ensemble_stacking", stack_oof, stack_test),
        ("Temporal Blending (2021 val)", "ensemble_blending", blend_oof, blend_test),
    ]:
        strategy_rows.append(
            {
                "name": label,
                "kind": kind,
                "oof_log_loss": round(float(log_loss(y_oof, np.clip(o_p, 1e-6, 1.0), labels=[0, 1, 2])), 4),
                "oof_accuracy": round(float(accuracy_score(y_oof, o_p.argmax(axis=1))), 4),
                **eval_multiclass(y_te, t_p),
            }
        )

    candidates = [r for r in indiv_rows if r["kind"] == "individual"] + strategy_rows
    winner = min(candidates, key=lambda r: r["oof_log_loss"])
    best_indiv_row = next(r for r in indiv_rows if r["name"] == best_indiv_name)
    ensemble_beat_individual = winner["kind"] != "individual"

    oof_map = {
        "Equal Soft Voting": eq_oof,
        "Weighted Soft Voting (OOF SLSQP)": wt_oof,
        "Stacking Meta-Learner (LogReg)": stack_oof,
        "Temporal Blending (2021 val)": blend_oof,
    }
    test_map = {
        "Equal Soft Voting": eq_test,
        "Weighted Soft Voting (OOF SLSQP)": wt_test,
        "Stacking Meta-Learner (LogReg)": stack_test,
        "Temporal Blending (2021 val)": blend_test,
    }
    w_oof_p = oof_map.get(winner["name"], oof_probas[names.index(best_indiv_name)])
    w_test_p = test_map.get(winner["name"], test_probas[names.index(best_indiv_name)])

    # Post-hoc calibration evaluated honestly Leave-One-Year-Out across temporal OOF years
    uncal_test_m = eval_multiclass(y_te, w_test_p)
    best_cal_method = "none"
    best_calibrator = None
    best_cal_oof_ll = float(log_loss(y_oof, np.clip(w_oof_p, 1e-6, 1.0), labels=[0, 1, 2]))

    for meth in ("temperature", "isotonic"):
        cal_oof = np.zeros_like(w_oof_p)
        for tr_i, va_i in oof_loyo:
            cf = ProbabilityCalibrator(method=meth).fit(w_oof_p[tr_i], y_oof[tr_i])
            cal_oof[va_i] = cf.transform(w_oof_p[va_i])
        ll = float(log_loss(y_oof, np.clip(cal_oof, 1e-6, 1.0), labels=[0, 1, 2]))
        if ll < best_cal_oof_ll - 1e-4:
            best_cal_oof_ll = ll
            best_cal_method = meth
            best_calibrator = ProbabilityCalibrator(method=meth).fit(w_oof_p, y_oof)

    final_test_p = best_calibrator.transform(w_test_p) if best_calibrator else w_test_p
    cal_test_m = eval_multiclass(y_te, final_test_p)
    cm = confusion_matrix(y_te, final_test_p.argmax(axis=1), labels=[0, 1, 2]).tolist()

    print("\n  Model / Strategy Comparison (sorted by Temporal OOF Log-Loss; Test = untouched 2022):")
    for r in sorted(candidates, key=lambda x: x["oof_log_loss"]):
        flag = "  <-- SELECTED" if r["name"] == winner["name"] else ""
        print(
            f"    {r['name']:33s} | OOF_LL={r['oof_log_loss']:.4f} | Test Acc={r['accuracy']*100:5.2f}% "
            f"| MacroF1={r['macro_f1']:.4f} | AUC={r['roc_auc_ovr']:.4f} | ECE={r['ece']:.4f}{flag}"
        )
    print(f"  Optimized OOF soft-vote weights: { {n: round(float(w), 3) for n, w in zip(names, opt_w) if w > 0.001} }")
    print(
        f"  Calibration selected: {best_cal_method} | Test LL: {uncal_test_m['log_loss']:.4f} -> {cal_test_m['log_loss']:.4f} "
        f"| ECE: {uncal_test_m['ece']:.4f} -> {cal_test_m['ece']:.4f} | Brier: {uncal_test_m['brier']:.4f} -> {cal_test_m['brier']:.4f}"
    )
    print(
        f"  Decision: {'ENSEMBLE SELECTED' if ensemble_beat_individual else 'RETAINED BEST INDIVIDUAL'} "
        f"({winner['name']}, delta OOF LL vs best individual = {winner['oof_log_loss'] - best_indiv_row['oof_log_loss']:+.4f})"
    )

    return {
        "base_models": base_models,
        "model_names": names,
        "opt_weights": opt_w,
        "blend_weights": blend_w,
        "stack_meta": stack_meta,
        "calibrator": best_calibrator,
        "calibration_method": best_cal_method,
        "winner_name": winner["name"],
        "winner_kind": winner["kind"],
        "best_individual_name": best_indiv_name,
        "ensemble_beat_individual": ensemble_beat_individual,
        "tertile_thresholds": [float(q33), float(q67)],
        "metrics": {
            "selected_architecture": winner["name"],
            "selected_kind": winner["kind"],
            "best_individual": best_indiv_name,
            "ensemble_beat_individual": ensemble_beat_individual,
            "delta_oof_log_loss_vs_best_individual": round(float(winner["oof_log_loss"] - best_indiv_row["oof_log_loss"]), 4),
            "calibration_method": best_cal_method,
            "calibration_temperature": round(float(best_calibrator.temperature), 4) if best_calibrator and best_cal_method == "temperature" else None,
            "uncalibrated_test": uncal_test_m,
            "selected_test_metrics": cal_test_m,
            "confusion_matrix": cm,
            "train_tertile_thresholds": [round(float(q33), 1), round(float(q67), 1)],
            "oof_weights": {n: round(float(w), 4) for n, w in zip(names, opt_w)},
            "temporal_blend_weights": {n: round(float(w), 4) for n, w in zip(names, blend_w)},
            "comparison_table": sorted(indiv_rows + strategy_rows, key=lambda x: x["oof_log_loss"] if x["oof_log_loss"] is not None else 99.0),
            "diversity_matrix": {"models": names, "disagreement_rate": disagree},
        },
    }


def run_binary_pipeline(train_df: pd.DataFrame, test_df: pd.DataFrame) -> dict[str, Any]:
    """Task 3: Top-25% High-Risk binary detector with Temporal OOF weight optimization."""
    p75 = float(np.quantile(train_df["total_crimes"], 0.75))
    y_tr = (train_df["total_crimes"] >= p75).astype(int).to_numpy()
    y_te = (test_df["total_crimes"] >= p75).astype(int).to_numpy()
    X_tr = train_df[FEATURE_COLS].to_numpy(dtype=np.float64)
    X_te = test_df[FEATURE_COLS].to_numpy(dtype=np.float64)
    temporal_splits, oof_mask = make_expanding_temporal_splits(train_df["year"].to_numpy())
    y_oof = y_tr[oof_mask]

    protos = {
        "XGBoost": XGBClassifier(
            n_estimators=180, max_depth=3, learning_rate=0.035, subsample=0.85, colsample_bytree=0.8,
            reg_lambda=4.0, eval_metric="logloss", random_state=RANDOM_STATE, n_jobs=1, verbosity=0,
        ),
        "ExtraTrees": ExtraTreesClassifier(
            n_estimators=180, max_depth=14, min_samples_leaf=4, random_state=RANDOM_STATE, n_jobs=1,
        ),
        "HistGB": HistGradientBoostingClassifier(
            max_depth=3, learning_rate=0.035, max_iter=180, min_samples_leaf=25, l2_regularization=4.0,
            random_state=RANDOM_STATE,
        ),
        "LogisticReg": make_pipeline(StandardScaler(), LogisticRegression(C=0.5, max_iter=1000, random_state=RANDOM_STATE)),
    }
    b_names = list(protos.keys())
    oof_p = [np.zeros((len(X_tr), 2), dtype=np.float64) for _ in b_names]
    test_p = []
    fitted = {}
    for j, name in enumerate(b_names):
        for tr_i, va_i in temporal_splits:
            m = clone(protos[name]).fit(X_tr[tr_i], y_tr[tr_i])
            oof_p[j][va_i] = m.predict_proba(X_tr[va_i])
        fm = clone(protos[name]).fit(X_tr, y_tr)
        fitted[name] = fm
        test_p.append(fm.predict_proba(X_te))

    oof_s = [p[oof_mask] for p in oof_p]
    opt_w = optimize_classification_weights(oof_s, y_oof, n_classes=2, l2_reg=0.004)
    p_ens_te = sum(w * p[:, 1] for w, p in zip(opt_w, test_p))
    pred_te = (p_ens_te >= 0.5).astype(int)

    metrics = {
        "architecture": "OOF-Weighted Soft Vote (" + " + ".join(f"{w:.2f} {n}" for n, w in zip(b_names, opt_w) if w >= 0.01) + ")",
        "weights": {n: round(float(w), 4) for n, w in zip(b_names, opt_w)},
        "threshold_volume_p75": round(p75, 1),
        "accuracy": round(float(accuracy_score(y_te, pred_te)), 4),
        "precision": round(float(precision_score(y_te, pred_te, zero_division=0)), 4),
        "recall": round(float(recall_score(y_te, pred_te, zero_division=0)), 4),
        "f1_score": round(float(f1_score(y_te, pred_te, zero_division=0)), 4),
        "roc_auc": round(float(roc_auc_score(y_te, p_ens_te)), 4),
        "brier": round(float(brier_score_loss(y_te, p_ens_te)), 4),
        "ece": compute_binary_ece(y_te, p_ens_te),
        "confusion_matrix": confusion_matrix(y_te, pred_te, labels=[0, 1]).tolist(),
    }
    print(
        f"\n[Task 3] Binary High-Risk Detector: {metrics['architecture']}\n"
        f"         Acc={metrics['accuracy']*100:.2f}% | F1={metrics['f1_score']:.3f} | AUC={metrics['roc_auc']:.4f} | Brier={metrics['brier']:.4f} | ECE={metrics['ece']:.4f}"
    )
    return {"models": fitted, "model_names": b_names, "weights": opt_w, "metrics": metrics}


def compute_conformal_halfwidth(reg_art: dict[str, Any], pred_log: np.ndarray, reg_std: np.ndarray) -> np.ndarray:
    """Compute distribution-shift-safe Mondrian conformal 90% half-widths in log1p space."""
    mondrian = reg_art.get("conformal_mondrian")
    if mondrian and mondrian.get("strata_edges") and mondrian.get("q90_by_stratum"):
        strata = np.digitize(pred_log, bins=mondrian["strata_edges"])
        q_arr = mondrian["q90_by_stratum"]
        g_q = float(mondrian.get("global_q90", 0.65))
        return np.array([max(float(q_arr[min(int(s), len(q_arr) - 1)]), g_q) for s in strata], dtype=np.float64)
    return float(reg_art.get("conformal_q90", 1.31)) * (reg_std + 0.35)


def run_category_ensembles(train_df: pd.DataFrame, test_df: pd.DataFrame, usable_df: pd.DataFrame) -> dict[str, Any]:
    """Temporal-CV hybrid ensembles per crime category head (replaces single RidgeCV)."""
    print("\n" + "=" * 78)
    print("TASK 4 — CATEGORY-HEAD TEMPORAL-CV ENSEMBLES (Violent, Women/Child, Cyber, Property)")
    print("=" * 78)
    X_tr = train_df[FEATURE_COLS].to_numpy(dtype=np.float64)
    X_te = test_df[FEATURE_COLS].to_numpy(dtype=np.float64)
    X_all = usable_df[FEATURE_COLS].to_numpy(dtype=np.float64)
    temporal_splits, oof_mask = make_expanding_temporal_splits(train_df["year"].to_numpy())

    cat_targets = {
        "violent_total": "log_violent",
        "women_child_total": "log_women",
        "cyber_financial_total": "log_cyber",
        "property_total": "log_property",
    }
    protos = {
        "RidgeCV": make_pipeline(RobustScaler(), RidgeCV(alphas=np.logspace(-1, 3, 13))),
        "Huber": make_pipeline(RobustScaler(), HuberRegressor(alpha=2.0, max_iter=600, epsilon=1.35)),
        "ExtraTrees": ExtraTreesRegressor(n_estimators=100, max_depth=12, min_samples_leaf=3, random_state=RANDOM_STATE, n_jobs=1),
        "HistGB": HistGradientBoostingRegressor(max_depth=3, learning_rate=0.04, max_iter=150, min_samples_leaf=20, l2_regularization=4.0, random_state=RANDOM_STATE),
    }
    m_names = list(protos.keys())
    prod_cat_models: dict[str, Any] = {}
    cat_metrics: dict[str, Any] = {}

    for raw_col, log_col in cat_targets.items():
        y_tr_log = train_df[log_col].to_numpy(dtype=np.float64)
        y_te_raw = test_df[raw_col].to_numpy(dtype=np.float64)
        y_all_log = usable_df[log_col].to_numpy(dtype=np.float64)
        y_oof = y_tr_log[oof_mask]

        oof_full = np.zeros((len(X_tr), len(m_names)), dtype=np.float64)
        te_mat = np.zeros((len(X_te), len(m_names)), dtype=np.float64)
        for j, name in enumerate(m_names):
            for tr_i, va_i in temporal_splits:
                m = clone(protos[name]).fit(X_tr[tr_i], y_tr_log[tr_i])
                oof_full[va_i, j] = np.clip(m.predict(X_tr[va_i]), 0.0, 13.0)
            fm = clone(protos[name]).fit(X_tr, y_tr_log)
            te_mat[:, j] = np.clip(fm.predict(X_te), 0.0, 13.0)

        oof_m = oof_full[oof_mask]
        opt_w = optimize_regression_weights(oof_m, y_oof, l2_reg=0.002)
        ens_oof_rmse = float(np.sqrt(mean_squared_error(y_oof, oof_m @ opt_w)))
        ridge_oof_rmse = float(np.sqrt(mean_squared_error(y_oof, oof_m[:, 0])))
        ridge_test = eval_regression(y_te_raw, te_mat[:, 0])
        ens_test = eval_regression(y_te_raw, te_mat @ opt_w)

        # Keep active non-zero models refit on all 2018-2022 data
        active_names = [n for n, w in zip(m_names, opt_w) if w > 0.02] or [m_names[int(np.argmin([np.sqrt(mean_squared_error(y_oof, oof_m[:, j])) for j in range(len(m_names))]))]]
        active_w = np.array([opt_w[m_names.index(n)] for n in active_names], dtype=np.float64)
        active_w = active_w / active_w.sum()
        fitted_active = {n: clone(protos[n]).fit(X_all, y_all_log) for n in active_names}

        prod_cat_models[raw_col] = {
            "model_names": active_names,
            "weights": [float(w) for w in active_w],
            "models": fitted_active,
        }
        cat_metrics[raw_col] = {
            "weights": {n: round(float(w), 4) for n, w in zip(active_names, active_w)},
            "oof_rmse_ridge": round(ridge_oof_rmse, 4),
            "oof_rmse_ensemble": round(ens_oof_rmse, 4),
            "ridge_test_r2_log": ridge_test["r2_log"],
            "ensemble_test_r2_log": ens_test["r2_log"],
            "ensemble_test_mae_raw": ens_test["mae_raw"],
            "delta_test_r2_log": round(ens_test["r2_log"] - ridge_test["r2_log"], 4),
        }
        print(
            f"  {raw_col:22s} | Ridge R2={ridge_test['r2_log']:.4f} -> Ens R2={ens_test['r2_log']:.4f} "
            f"(Δ={ens_test['r2_log'] - ridge_test['r2_log']:+.4f}) | MAE={ens_test['mae_raw']:.1f} | w={cat_metrics[raw_col]['weights']}"
        )

    return {"models": prod_cat_models, "metrics": cat_metrics}


def predict_category_ensemble(cat_entry: Any, X: np.ndarray) -> np.ndarray:
    if isinstance(cat_entry, dict) and "models" in cat_entry:
        out = np.zeros(len(X), dtype=np.float64)
        for n, w in zip(cat_entry["model_names"], cat_entry["weights"]):
            out += w * np.clip(cat_entry["models"][n].predict(X), 0.0, 13.0)
        return np.clip(out, 0.0, 13.0)
    return np.clip(cat_entry.predict(X), 0.0, 13.0)


def predict_reg_ensemble(reg_art: dict[str, Any], X: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Unified regression prediction returning (pred_log, stable_model_std)."""
    names = reg_art["model_names"]
    mat = np.column_stack([_safe_reg_predict(reg_art["base_models"][n], X) for n in names])
    stable_names = reg_art.get("stable_names") or names
    stable_idx = [names.index(n) for n in stable_names if n in names] or list(range(len(names)))
    mat_s = mat[:, stable_idx]
    std = np.maximum(mat_s.std(axis=1), 0.05)

    kind = reg_art["winner_kind"]
    if kind == "ensemble_equal":
        return mat_s.mean(axis=1), std
    if kind == "ensemble_weighted":
        return np.clip(mat @ reg_art["opt_weights"], 0.0, 14.0), std
    if kind == "ensemble_blending":
        return np.clip(mat @ reg_art["blend_weights"], 0.0, 14.0), std
    if kind == "ensemble_stacking":
        return np.clip(reg_art["stack_meta"].predict(mat_s), 0.0, 14.0), std
    return mat[:, names.index(reg_art["best_individual_name"])], std


def predict_clf_ensemble(clf_art: dict[str, Any], X: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Unified calibrated probability prediction returning (proba, mean_disagreement_std)."""
    names = clf_art["model_names"]
    probas = [clf_art["base_models"][n].predict_proba(X) for n in names]
    stacked = np.stack(probas, axis=0)
    disagreement = stacked.std(axis=0).mean(axis=1)
    kind = clf_art["winner_kind"]
    if kind == "ensemble_equal":
        raw_p = stacked.mean(axis=0)
    elif kind == "ensemble_weighted":
        raw_p = sum(w * p for w, p in zip(clf_art["opt_weights"], probas))
    elif kind == "ensemble_blending":
        raw_p = sum(w * p for w, p in zip(clf_art["blend_weights"], probas))
    elif kind == "ensemble_stacking":
        raw_p = clf_art["stack_meta"].predict_proba(np.hstack(probas))
    else:
        raw_p = probas[names.index(clf_art["best_individual_name"])]

    if clf_art.get("calibrator") is not None:
        raw_p = clf_art["calibrator"].transform(raw_p)
    raw_p = np.clip(raw_p, 1e-6, 1.0)
    raw_p = raw_p / raw_p.sum(axis=1, keepdims=True)
    return raw_p, disagreement


def _benchmark_reg_latency(
    base_models: dict[str, Any],
    names: list[str],
    stable_names: list[str],
    winner_kind: str,
    opt_w: np.ndarray,
    blend_w: np.ndarray,
    stack_meta: Any,
    X_te: np.ndarray,
) -> dict[str, float]:
    sample = X_te[:1]
    art = {
        "base_models": base_models,
        "model_names": names,
        "stable_names": stable_names,
        "winner_kind": winner_kind,
        "opt_weights": opt_w,
        "blend_weights": blend_w,
        "stack_meta": stack_meta,
        "best_individual_name": names[0],
    }
    predict_reg_ensemble(art, sample)
    single_times = []
    for _ in range(40):
        t0 = time.perf_counter()
        predict_reg_ensemble(art, sample)
        single_times.append((time.perf_counter() - t0) * 1000.0)

    t0 = time.perf_counter()
    predict_reg_ensemble(art, X_te)
    batch_ms = (time.perf_counter() - t0) * 1000.0

    xgb_ref = base_models["XGBoost"]
    ref_times = []
    for _ in range(40):
        t0 = time.perf_counter()
        xgb_ref.predict(sample)
        ref_times.append((time.perf_counter() - t0) * 1000.0)

    return {
        "ensemble_single_p50_ms": round(float(np.median(single_times)), 2),
        "ensemble_single_p95_ms": round(float(np.quantile(single_times, 0.95)), 2),
        "ensemble_batch_733_ms": round(float(batch_ms), 2),
        "xgb_single_p50_ms": round(float(np.median(ref_times)), 2),
    }


def train_hybrid_ensemble() -> dict[str, Any]:
    t_start = time.perf_counter()
    panel_path = DATA_DIR / "ncrb_district_2017_2022.csv"
    if not panel_path.exists():
        raise FileNotFoundError(f"Missing {panel_path}. Run build_ncrb_dataset.py first.")

    panel = pd.read_csv(panel_path)
    feat_df = build_enriched_causal_features(panel)
    usable = feat_df.dropna(subset=["lag1_log_total"]).copy().reset_index(drop=True)

    train_df = usable[usable["year"] <= 2021].copy().reset_index(drop=True)
    test_df = usable[usable["year"] == 2022].copy().reset_index(drop=True)
    print(
        f"Loaded NCRB panel: {len(panel):,} rows | Train 2018-2021: {len(train_df):,} "
        f"| Untouched Test 2022: {len(test_df):,} | Features: {len(FEATURE_COLS)}"
    )

    reg_res = run_regression_pipeline(train_df, test_df)
    clf_res = run_classification_pipeline(train_df, test_df)
    bin_res = run_binary_pipeline(train_df, test_df)

    # Refit winning production models on ALL 2018-2022 data for 2023 forward forecasting
    print("\nRefitting winning hybrid ensemble on all 2018-2022 data & forecasting 2023...")
    X_all = usable[FEATURE_COLS].to_numpy(dtype=np.float64)
    y_all_log = usable["log_total"].to_numpy(dtype=np.float64)
    q33_all, q67_all = np.quantile(usable["total_crimes"], [0.3333, 0.6667])
    p75_all = float(np.quantile(usable["total_crimes"], 0.75))
    y_all_tier = np.digitize(usable["total_crimes"].to_numpy(), bins=[q33_all, q67_all])
    y_all_bin = (usable["total_crimes"] >= p75_all).astype(int).to_numpy()

    # Keep only active regression base models needed by the winning strategy & diversity spread
    reg_keep_names = list(
        dict.fromkeys(
            reg_res["stable_names"]
            + [n for n, w in zip(reg_res["model_names"], reg_res["opt_weights"]) if w > 0.001]
            + [n for n, w in zip(reg_res["model_names"], reg_res["blend_weights"]) if w > 0.001]
            + [reg_res["best_individual_name"]]
        )
    )
    prod_reg_bases = {n: clone(reg_res["base_models"][n]).fit(X_all, y_all_log) for n in reg_keep_names}
    keep_idx = [reg_res["model_names"].index(n) for n in reg_keep_names]
    reg_opt_w = reg_res["opt_weights"][keep_idx]
    reg_blend_w = reg_res["blend_weights"][keep_idx]

    # Prune zero-weight classifiers unless needed by winning strategy
    if clf_res["winner_kind"] == "ensemble_weighted":
        clf_keep_names = [n for n, w in zip(clf_res["model_names"], clf_res["opt_weights"]) if w > 0.001]
    elif clf_res["winner_kind"] == "ensemble_blending":
        clf_keep_names = [n for n, w in zip(clf_res["model_names"], clf_res["blend_weights"]) if w > 0.001]
    elif clf_res["winner_kind"] == "individual":
        clf_keep_names = [clf_res["best_individual_name"]]
    else:
        clf_keep_names = list(clf_res["model_names"])
    # Ensure at least 2 models if ensemble
    if len(clf_keep_names) == 0:
        clf_keep_names = list(clf_res["model_names"])
    prod_clf_bases = {n: clone(clf_res["base_models"][n]).fit(X_all, y_all_tier) for n in clf_keep_names}
    clf_keep_idx = [clf_res["model_names"].index(n) for n in clf_keep_names]
    clf_opt_w = clf_res["opt_weights"][clf_keep_idx]
    clf_blend_w = clf_res["blend_weights"][clf_keep_idx]
    if clf_opt_w.sum() > 0:
        clf_opt_w = clf_opt_w / clf_opt_w.sum()
    if clf_blend_w.sum() > 0:
        clf_blend_w = clf_blend_w / clf_blend_w.sum()

    prod_bin_models = {n: clone(m).fit(X_all, y_all_bin) for n, m in bin_res["models"].items()}

    cat_res = run_category_ensembles(train_df, test_df, usable)
    cat_models = cat_res["models"]

    prod_reg_art = {
        "base_models": prod_reg_bases,
        "model_names": reg_keep_names,
        "stable_names": [n for n in reg_res["stable_names"] if n in reg_keep_names],
        "opt_weights": reg_opt_w,
        "blend_weights": reg_blend_w,
        "stack_meta": reg_res["stack_meta"],
        "winner_name": reg_res["winner_name"],
        "winner_kind": reg_res["winner_kind"],
        "best_individual_name": reg_res["best_individual_name"],
        "conformal_q90": reg_res["conformal_q90"],
        "conformal_mondrian": reg_res["conformal_mondrian"],
    }
    prod_clf_art = {
        "base_models": prod_clf_bases,
        "model_names": clf_keep_names,
        "opt_weights": clf_opt_w,
        "blend_weights": clf_blend_w,
        "stack_meta": clf_res["stack_meta"],
        "calibrator": clf_res["calibrator"],
        "calibration_method": clf_res["calibration_method"],
        "winner_name": clf_res["winner_name"],
        "winner_kind": clf_res["winner_kind"],
        "best_individual_name": clf_res["best_individual_name"],
    }

    # Generate 2023 forecasts with full Mondrian conformal uncertainty metadata
    f23 = build_forecast_frame(panel)
    X_23 = f23[FEATURE_COLS].to_numpy(dtype=np.float64)
    p_log_23, reg_std_23 = predict_reg_ensemble(prod_reg_art, X_23)
    pi_hw_23 = compute_conformal_halfwidth(prod_reg_art, p_log_23, reg_std_23)

    p_tot_23 = np.round(np.expm1(p_log_23)).astype(int)
    p_low_23 = np.round(np.expm1(np.maximum(0.0, p_log_23 - pi_hw_23))).astype(int)
    p_hi_23 = np.round(np.expm1(p_log_23 + pi_hw_23)).astype(int)

    tier_p_23, clf_std_23 = predict_clf_ensemble(prod_clf_art, X_23)
    tier_ids_23 = tier_p_23.argmax(axis=1)
    entropy_23 = -np.sum(tier_p_23 * np.log(np.clip(tier_p_23, 1e-9, 1.0)), axis=1) / np.log(3.0)
    bin_p_23 = sum(
        w * prod_bin_models[n].predict_proba(X_23)[:, 1]
        for n, w in zip(bin_res["model_names"], bin_res["weights"])
    )

    cat_preds_matrix = {
        tc: np.round(np.maximum(0.0, np.expm1(predict_category_ensemble(cm, X_23)))).astype(int)
        for tc, cm in cat_models.items()
    }

    tier_labels = ["Low", "Medium", "High"]
    last_2022 = panel[panel["year"] == 2022].set_index(["state_code", "district_code"])
    out_rows = []
    for idx, row in f23.iterrows():
        key = (row["state_code"], row["district_code"])
        act22 = int(last_2022.loc[key, "total_crimes"]) if key in last_2022.index else int(round(np.expm1(row["lag1_log_total"])))
        cat_preds = {tc: int(arr[idx]) for tc, arr in cat_preds_matrix.items()}
        ent = float(entropy_23[idx])
        conf_label = "High" if ent < 0.35 else ("Moderate" if ent < 0.65 else "Low")
        out_rows.append(
            {
                "state_code": int(row["state_code"]),
                "state_name": str(row["state_name"]),
                "district_code": int(row["district_code"]),
                "district_name": str(row["district_name"]),
                "actual_2022_total": act22,
                "forecast_2023_total": int(p_tot_23[idx]),
                "forecast_2023_low_90": int(p_low_23[idx]),
                "forecast_2023_high_90": int(p_hi_23[idx]),
                "forecast_2023_violent": cat_preds["violent_total"],
                "forecast_2023_women_child": cat_preds["women_child_total"],
                "forecast_2023_cyber_financial": cat_preds["cyber_financial_total"],
                "forecast_2023_property": cat_preds["property_total"],
                "yoy_change_pct": round(((int(p_tot_23[idx]) - act22) / max(1, act22)) * 100.0, 1),
                "predicted_risk_tier": tier_labels[int(tier_ids_23[idx])],
                "prob_low": round(float(tier_p_23[idx][0]), 3),
                "prob_medium": round(float(tier_p_23[idx][1]), 3),
                "prob_high": round(float(tier_p_23[idx][2]), 3),
                "high_risk_top25_prob": round(float(bin_p_23[idx]), 3),
                "ensemble_uncertainty_std": round(float(reg_std_23[idx]), 4),
                "tier_disagreement_std": round(float(clf_std_23[idx]), 4),
                "prediction_entropy": round(ent, 3),
                "confidence_label": conf_label,
            }
        )

    forecast_df = pd.DataFrame(out_rows).sort_values("forecast_2023_total", ascending=False).reset_index(drop=True)
    forecast_path = DATA_DIR / "ncrb_district_forecasts_2023.csv"
    forecast_df.to_csv(forecast_path, index=False)

    # Preserve existing 2001-2014 historical validation
    prev_hist_val = {}
    prev_metrics_path = MODELS_DIR / "ncrb_model_metrics.json"
    if prev_metrics_path.exists():
        with open(prev_metrics_path, "r", encoding="utf-8") as fh:
            prev_hist_val = json.load(fh).get("historical_2001_2014_validation", {})

    elapsed_s = round(time.perf_counter() - t_start, 2)

    bundle = {
        "schema_version": 3,
        "feature_columns": FEATURE_COLS,
        "tier_labels": tier_labels,
        "tertile_thresholds": [float(q33_all), float(q67_all)],
        "high_risk_p75_threshold": p75_all,
        "regression": prod_reg_art,
        "classification": prod_clf_art,
        "binary_ensemble": {
            "model_names": bin_res["model_names"],
            "weights": [float(w) for w in bin_res["weights"]],
            "models": prod_bin_models,
        },
        "category_models": cat_models,
        "training_timestamp": datetime.now(timezone.utc).isoformat(),
    }

    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    ens_bundle_path = MODELS_DIR / "ncrb_hybrid_ensemble.pkl"
    joblib.dump(bundle, ens_bundle_path, compress=5)
    size_mb = round(ens_bundle_path.stat().st_size / (1024 * 1024), 2)

    t_load = time.perf_counter()
    joblib.load(ens_bundle_path)
    load_ms = round((time.perf_counter() - t_load) * 1000.0, 1)

    report: dict[str, Any] = {
        "schema_version": 3,
        "dataset": "Official NCRB District-Wise Crime Records (2017-2022, 25 Categories)",
        "trained_at": bundle["training_timestamp"],
        "training_duration_s": elapsed_s,
        "artifact_path": "models/ncrb_hybrid_ensemble.pkl",
        "artifact_size_mb": size_mb,
        "artifact_load_ms": load_ms,
        "pruned_regression_models": reg_keep_names,
        "pruned_classification_models": clf_keep_names,
        "feature_count": len(FEATURE_COLS),
        "feature_columns": FEATURE_COLS,
        "cv_strategy": (
            "Expanding-Window Temporal CV strictly inside 2018-2021 "
            "([2018]->2019, [2018-19]->2020, [2018-20]->2021); untouched 2022 holdout (n=733)"
        ),
        "leakage_prevention": (
            "Strictly causal lag features (years <= t-1), arbitrary integer state_code dropped. "
            "Hyperparameter tuning, OOF stacking meta-learners (LOYO-evaluated), SLSQP simplex weights, "
            "temporal 2021 blending, probability calibration (LOYO-evaluated), and conformal PI quantiles "
            "are all fit strictly inside 2018-2021. The 2022 test set (n=733) is untouched until final evaluation."
        ),
        "cv_audit_note": (
            "Replaced random StratifiedKFold after detecting same-district entity leakage across panel years: "
            "random K-fold favored boosting trees (OOF RMSE 0.4055 -> Test R2_log 0.8961, PI90 coverage 83.8%, 34.14 MB bundle). "
            "Expanding-Window Temporal CV aligns validation directly with forward-year forecasting."
        ),
        "regression_ensemble": reg_res["metrics"],
        "classification_ensemble": clf_res["metrics"],
        "binary_ensemble": bin_res["metrics"],
        "category_ensembles": cat_res["metrics"],
        "historical_2001_2014_validation": prev_hist_val,
    }

    ens_metrics_path = MODELS_DIR / "ncrb_ensemble_metrics.json"
    with open(ens_metrics_path, "w", encoding="utf-8") as fh:
        json.dump(report, fh, indent=2)

    synced_legacy = {
        "schema_version": 3,
        "dataset": report["dataset"],
        "historical_archive": "Official NCRB District-Wise IPC (2001-2014)",
        "trained_at": report["trained_at"],
        "panel_rows": int(len(panel)),
        "supervised_rows": int(len(usable)),
        "states_count": int(panel["state_name"].nunique()),
        "districts_count": int(panel[["state_code", "district_code"]].drop_duplicates().shape[0]),
        "forecasts_2023_count": int(len(forecast_df)),
        "feature_count": len(FEATURE_COLS),
        "feature_columns": FEATURE_COLS,
        "leakage_prevention": report["leakage_prevention"],
        "volume_regression": {
            "selected_model": reg_res["metrics"]["selected_architecture"],
            "holdout_year": 2022,
            "train_years": "2018-2021",
            "test_samples": int(len(test_df)),
            "metrics": reg_res["metrics"]["selected_test_metrics"],
            "pi90_actual_2022_coverage": reg_res["metrics"]["conformal_pi90_coverage_2022"],
            "benchmark": [
                {
                    "model": r["name"],
                    "r2_log": r["r2_log"],
                    "r2_raw": r["r2_raw"],
                    "mae_log": r["mae_log"],
                    "rmse_log": r["rmse_log"],
                    "mae_raw": r["mae_raw"],
                    "rmse_raw": r["rmse_raw"],
                    "within_25pct": r["within_25pct"],
                    "within_50pct": r["within_50pct"],
                }
                for r in reg_res["metrics"]["comparison_table"]
            ],
        },
        "risk_tier_classification": {
            "selected_model": clf_res["metrics"]["selected_architecture"],
            "holdout_year": 2022,
            "classes": tier_labels,
            "train_tertile_thresholds": clf_res["metrics"]["train_tertile_thresholds"],
            "metrics": clf_res["metrics"]["selected_test_metrics"],
            "confusion_matrix": clf_res["metrics"]["confusion_matrix"],
            "benchmark": [
                {
                    "model": r["name"],
                    "accuracy": r["accuracy"],
                    "balanced_accuracy": r["balanced_accuracy"],
                    "macro_f1": r["macro_f1"],
                    "weighted_f1": r["weighted_f1"],
                    "roc_auc_ovr": r["roc_auc_ovr"],
                }
                for r in clf_res["metrics"]["comparison_table"]
            ],
        },
        "binary_high_risk_detector": bin_res["metrics"],
        "historical_2001_2014_validation": prev_hist_val,
        "hybrid_ensemble_summary": {
            "artifact_size_mb": size_mb,
            "artifact_load_ms": load_ms,
            "regression_winner": reg_res["winner_name"],
            "regression_ensemble_won": reg_res["ensemble_beat_individual"],
            "classification_winner": clf_res["winner_name"],
            "classification_ensemble_won": clf_res["ensemble_beat_individual"],
            "calibration_method": clf_res["calibration_method"],
        },
    }
    with open(prev_metrics_path, "w", encoding="utf-8") as fh:
        json.dump(synced_legacy, fh, indent=2)

    print(f"\nUnified artifact saved: {ens_bundle_path} ({size_mb} MB, cold load {load_ms} ms)")
    print(f"Active reg models: {reg_keep_names} | Active clf models: {clf_keep_names}")
    print(f"Total pipeline runtime: {elapsed_s}s")
    return report


if __name__ == "__main__":
    train_hybrid_ensemble()
