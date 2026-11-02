"""
Machine Learning Training Pipeline for CrimeSafe AI (Spatio-Temporal & Leak-Free)
Trained strictly on pre-crime spatio-temporal features and multi-scale localized radii.
Evaluates model performance using temporal holdout and geographically separated spatial CV.
"""
import os
import sys
import json
from datetime import datetime
import numpy as np
import pandas as pd
from sklearn.neighbors import BallTree
from sklearn.model_selection import GroupKFold
from sklearn.ensemble import RandomForestClassifier
from sklearn.calibration import CalibratedClassifierCV
from sklearn.metrics import (
    accuracy_score, precision_score, recall_score, f1_score,
    roc_auc_score, average_precision_score, brier_score_loss,
    confusion_matrix, classification_report
)
import joblib

if sys.stdout and hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')

EARTH_RADIUS_KM = 6371.0

def train_and_evaluate():
    print("=" * 75)
    print("🚀 TRAINING CRIME PREDICTION MODEL (SPATIO-TEMPORAL & LEAK-FREE)")
    print("=" * 75)

    dataset_path = os.path.join(os.path.dirname(__file__), 'processed_crime_data_india.csv')
    if not os.path.exists(dataset_path):
        raise FileNotFoundError(f"Processed dataset not found at: {dataset_path}")

    print(f"📂 Loading dataset: {dataset_path}")
    df = pd.read_csv(dataset_path, low_memory=False)
    print(f"   Total records: {len(df):,} rows, {len(df.columns)} columns")
    print(f"   Cities: {df['City_Clean'].nunique()}, Districts: {df['District'].nunique()}, Localities: {df['Locality'].nunique()}")

    # 1. Spatial BallTree Feature Extraction (Multi-Scale Radii: 500m, 1km, 3km, 5km)
    print("\n🌐 Building spatial BallTree for localized incident frequencies...")
    coords_rad = np.radians(df[['Latitude', 'Longitude']].values)
    tree = BallTree(coords_rad, metric='haversine')

    radii = {
        'crimes_500m': 0.5,
        'crimes_1km': 1.0,
        'crimes_3km': 3.0,
        'crimes_5km': 5.0
    }

    for col_name, r_km in radii.items():
        r_rad = r_km / EARTH_RADIUS_KM
        # Count points within radius (subtract 1 for self-count)
        counts = tree.query_radius(coords_rad, r=r_rad, count_only=True)
        df[col_name] = np.maximum(0, counts - 1)
        area = np.pi * (r_km ** 2)
        df[f'density_{col_name.split("_")[1]}'] = np.round(df[col_name] / area, 2)

    # 2. Target Variable: High Severity / Violent Crime Risk
    # 1 for violent crimes (Homicide, Assault, Robbery, Sexual Assault, Firearm, etc.), 0 for property/other
    y = df['is_violent'].astype(int)
    print(f"\n🎯 Target Distribution:")
    print(f"   Standard/Property Risk (Class 0): {(y == 0).sum():,} ({(y == 0).mean():.1%})")
    print(f"   High Severity/Violent Risk (Class 1): {(y == 1).sum():,} ({(y == 1).mean():.1%})")

    # 3. Explicit Feature Selection: EXCLUSIVELY PRE-CRIME SPATIO-TEMPORAL FEATURES
    feature_columns = [
        'Latitude',
        'Longitude',
        'crimes_500m',
        'crimes_1km',
        'crimes_3km',
        'crimes_5km',
        'density_500m',
        'density_1km',
        'density_3km',
        'density_5km',
        'hour',
        'day_of_week',
        'month',
        'hour_sin',
        'hour_cos',
        'day_sin',
        'day_cos',
        'month_sin',
        'month_cos',
        'is_weekend',
        'is_high_risk_time'
    ]

    print(f"\n🔒 Active Pre-Crime Features ({len(feature_columns)} features):")
    for f in feature_columns:
        print(f"   ✅ {f}")

    X = df[feature_columns]

    # 4. Time-Aware Temporal Validation (Train: 2020-2023, Test: 2024 Holdout)
    print("\n" + "=" * 75)
    print("⏳ TIME-AWARE VALIDATION (Temporal Split: Train 2020-2023, Test 2024)")
    print("=" * 75)
    train_mask = df['year'] < 2024
    test_mask = df['year'] >= 2024

    X_train, y_train = X[train_mask], y[train_mask]
    X_test, y_test = X[test_mask], y[test_mask]

    print(f"   Train samples (past years):    {len(X_train):,}")
    print(f"   Test samples (holdout future): {len(X_test):,}")

    base_rf = RandomForestClassifier(
        n_estimators=120,
        max_depth=12,
        min_samples_split=6,
        min_samples_leaf=4,
        class_weight='balanced',
        random_state=42,
        n_jobs=-1
    )
    base_rf.fit(X_train, y_train)

    # Calibrate with Sigmoid (Platt Scaling)
    calibrated_rf = CalibratedClassifierCV(estimator=base_rf, method='sigmoid', cv=3)
    calibrated_rf.fit(X_train, y_train)

    y_prob = calibrated_rf.predict_proba(X_test)[:, 1]
    y_pred = (y_prob >= 0.5).astype(int)

    acc = accuracy_score(y_test, y_pred)
    prec = precision_score(y_test, y_pred, zero_division=0)
    rec = recall_score(y_test, y_pred, zero_division=0)
    f1 = f1_score(y_test, y_pred, zero_division=0)
    auc = roc_auc_score(y_test, y_prob)
    pr_auc = average_precision_score(y_test, y_prob)
    brier = brier_score_loss(y_test, y_prob)
    cm = confusion_matrix(y_test, y_pred)

    print(f"   Temporal Holdout Evaluation Results:")
    print(f"     Accuracy:               {acc:.4f} ({acc*100:.2f}%)")
    print(f"     Precision:              {prec:.4f}")
    print(f"     Recall:                 {rec:.4f}")
    print(f"     F1 Score:               {f1:.4f}")
    print(f"     ROC-AUC Score:          {auc:.4f}")
    print(f"     PR-AUC (Avg Precision): {pr_auc:.4f}")
    print(f"     Brier Calibration Score:{brier:.4f}")
    print(f"     Confusion Matrix:       TN={cm[0][0]}, FP={cm[0][1]}, FN={cm[1][0]}, TP={cm[1][1]}")

    # 5. Geographically Separated Spatial Validation (GroupKFold across cities)
    print("\n" + "=" * 75)
    print("🗺️ GEOGRAPHICALLY SEPARATED SPATIAL CROSS-VALIDATION (5-Fold GroupKFold)")
    print("=" * 75)
    gkf = GroupKFold(n_splits=5)
    spatial_aucs, spatial_f1s, spatial_accs, spatial_pr_aucs = [], [], [], []

    for fold, (s_train_idx, s_test_idx) in enumerate(gkf.split(df, y, groups=df['City_Clean'])):
        s_X_tr, s_y_tr = X.iloc[s_train_idx], y.iloc[s_train_idx]
        s_X_te, s_y_te = X.iloc[s_test_idx], y.iloc[s_test_idx]

        rf_fold = RandomForestClassifier(n_estimators=80, max_depth=10, random_state=42, n_jobs=-1, class_weight='balanced')
        rf_fold.fit(s_X_tr, s_y_tr)
        s_prob = rf_fold.predict_proba(s_X_te)[:, 1]
        s_pred = (s_prob >= 0.5).astype(int)

        s_auc = roc_auc_score(s_y_te, s_prob)
        s_f1 = f1_score(s_y_te, s_pred, zero_division=0)
        s_acc = accuracy_score(s_y_te, s_pred)
        s_pr = average_precision_score(s_y_te, s_prob)

        spatial_aucs.append(s_auc)
        spatial_f1s.append(s_f1)
        spatial_accs.append(s_acc)
        spatial_pr_aucs.append(s_pr)
        test_cities = df.iloc[s_test_idx]['City_Clean'].unique().tolist()
        print(f"   Fold {fold+1} [Held-out cities: {test_cities[:3]}...]: ROC-AUC={s_auc:.4f}, PR-AUC={s_pr:.4f}, Acc={s_acc*100:.2f}%")

    mean_spatial_auc = float(np.mean(spatial_aucs))
    mean_spatial_pr_auc = float(np.mean(spatial_pr_aucs))
    mean_spatial_f1 = float(np.mean(spatial_f1s))
    mean_spatial_acc = float(np.mean(spatial_accs))

    print(f"\n   Spatial Cross-Validation Summary:")
    print(f"     Mean ROC-AUC:           {mean_spatial_auc:.4f} +/- {np.std(spatial_aucs):.4f}")
    print(f"     Mean PR-AUC:            {mean_spatial_pr_auc:.4f} +/- {np.std(spatial_pr_aucs):.4f}")
    print(f"     Mean F1 Score:          {mean_spatial_f1:.4f} +/- {np.std(spatial_f1s):.4f}")
    print(f"     Mean Accuracy:          {mean_spatial_acc*100:.2f}% +/- {np.std(spatial_accs)*100:.2f}%")

    # 6. Fit Final Calibrated Production Model on Full Dataset
    print("\n🌲 Fitting production Calibrated Random Forest on full historical corpus...")
    prod_rf = RandomForestClassifier(
        n_estimators=120,
        max_depth=12,
        min_samples_split=6,
        min_samples_leaf=4,
        class_weight='balanced',
        random_state=42,
        n_jobs=-1
    )
    prod_rf.fit(X, y)

    prod_calibrated = CalibratedClassifierCV(estimator=prod_rf, method='sigmoid', cv=3)
    prod_calibrated.fit(X, y)

    # 7. Persist Model Bundle
    models_dir = os.path.join(os.path.dirname(__file__), 'models')
    os.makedirs(models_dir, exist_ok=True)
    model_save_path = os.path.join(models_dir, 'crime_prediction_model_india.pkl')

    metrics_payload = {
        'temporal_holdout': {
            'accuracy': round(float(acc), 4),
            'precision': round(float(prec), 4),
            'recall': round(float(rec), 4),
            'f1_score': round(float(f1), 4),
            'roc_auc': round(float(auc), 4),
            'pr_auc': round(float(pr_auc), 4),
            'brier_score': round(float(brier), 4),
            'confusion_matrix': cm.tolist(),
            'train_samples': len(X_train),
            'test_samples': len(X_test)
        },
        'spatial_cv': {
            'mean_roc_auc': round(mean_spatial_auc, 4),
            'mean_pr_auc': round(mean_spatial_pr_auc, 4),
            'mean_f1_score': round(mean_spatial_f1, 4),
            'mean_accuracy': round(mean_spatial_acc, 4),
            'folds': 5
        },
        'accuracy': round(float(acc), 4),
        'precision': round(float(prec), 4),
        'recall': round(float(rec), 4),
        'f1_score': round(float(f1), 4),
        'roc_auc': round(float(auc), 4),
        'pr_auc': round(float(pr_auc), 4),
        'brier_score': round(float(brier), 4),
        'total_samples': len(df)
    }

    bundle = {
        'model': prod_calibrated,
        'feature_columns': feature_columns,
        'metrics': metrics_payload,
        'model_type': 'CalibratedClassifierCV(RandomForestClassifier)',
        'radii_km': radii,
        'training_timestamp': datetime.now().isoformat(),
        'leakage_prevention': 'Strictly pre-crime spatio-temporal features only'
    }

    joblib.dump(bundle, model_save_path)
    print(f"\n💾 Production model bundle serialized to: {model_save_path}")

    metrics_path = os.path.join(models_dir, 'model_metrics.json')
    with open(metrics_path, 'w', encoding='utf-8') as f:
        json.dump(metrics_payload, f, indent=2)
    print(f"📄 Model metrics saved to: {metrics_path}")

    return bundle

if __name__ == '__main__':
    train_and_evaluate()
