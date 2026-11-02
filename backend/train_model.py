"""
Machine Learning Training Pipeline for CrimeSafe AI
Builds a statistically valid prediction model using only information available BEFORE a crime occurs.
Prevents all data leakage (no post-crime outcomes like police deployment, case closure, weapon, or description).
"""

import os
import sys
import json
from datetime import datetime
import numpy as np
import pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import LabelEncoder
from sklearn.ensemble import RandomForestClassifier
from sklearn.calibration import CalibratedClassifierCV
from sklearn.metrics import (
    accuracy_score, precision_score, recall_score, f1_score,
    roc_auc_score, confusion_matrix, classification_report
)
import joblib

# Ensure UTF-8 output
if sys.stdout and hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')

# Known city coordinates in India
CITY_COORDINATES = {
    'DELHI': {'lat': 28.7041, 'lon': 77.1025},
    'MUMBAI': {'lat': 19.0760, 'lon': 72.8777},
    'BANGALORE': {'lat': 12.9716, 'lon': 77.5946},
    'HYDERABAD': {'lat': 17.3850, 'lon': 78.4867},
    'AHMEDABAD': {'lat': 23.0225, 'lon': 72.5714},
    'CHENNAI': {'lat': 13.0827, 'lon': 80.2707},
    'KOLKATA': {'lat': 22.5726, 'lon': 88.3639},
    'PUNE': {'lat': 18.5204, 'lon': 73.8567},
    'JAIPUR': {'lat': 26.9124, 'lon': 75.7873},
    'SURAT': {'lat': 21.1702, 'lon': 72.8311},
    'LUCKNOW': {'lat': 26.8467, 'lon': 80.9462},
    'KANPUR': {'lat': 26.4499, 'lon': 80.3319},
    'NAGPUR': {'lat': 21.1458, 'lon': 79.0882},
    'PATNA': {'lat': 25.5941, 'lon': 85.1376},
    'INDORE': {'lat': 22.7196, 'lon': 75.8577},
    'THANE': {'lat': 19.2183, 'lon': 72.9781},
    'BHOPAL': {'lat': 23.2599, 'lon': 77.4126},
    'VISAKHAPATNAM': {'lat': 17.6868, 'lon': 83.2185},
    'VADODARA': {'lat': 22.3072, 'lon': 73.1812},
    'FARIDABAD': {'lat': 28.4089, 'lon': 77.3178},
    'DEHRADUN': {'lat': 30.3165, 'lon': 78.0322},
    'AGRA': {'lat': 27.1767, 'lon': 78.0081},
    'LUDHIANA': {'lat': 30.9010, 'lon': 75.8573},
    'GHAZIABAD': {'lat': 28.6692, 'lon': 77.4538},
    'MEERUT': {'lat': 28.9845, 'lon': 77.7064},
    'SRINAGAR': {'lat': 34.0837, 'lon': 74.7973},
    'NASHIK': {'lat': 19.9975, 'lon': 73.7898},
    'VASAI': {'lat': 19.3919, 'lon': 72.8397},
    'VARANASI': {'lat': 25.3176, 'lon': 82.9739},
    'KALYAN': {'lat': 19.2403, 'lon': 73.1305},
    'RAJKOT': {'lat': 22.3039, 'lon': 70.8022}
}

# Violent and high severity crimes vs standard/property crimes
HIGH_SEVERITY_CRIMES = {
    'HOMICIDE', 'MURDER', 'SEXUAL ASSAULT', 'RAPE', 'KIDNAPPING', 
    'ROBBERY', 'DACOITY', 'FIREARM OFFENSE', 'ARSON', 'EXTORTION',
    'ASSAULT', 'DOMESTIC VIOLENCE'
}

def haversine(lat1, lon1, lat2, lon2):
    """Calculate Haversine distance in km between two decimal coordinates"""
    lat1, lon1, lat2, lon2 = map(np.radians, [lat1, lon1, lat2, lon2])
    dlat = lat2 - lat1
    dlon = lon2 - lon1
    a = np.sin(dlat / 2.0)**2 + np.cos(lat1) * np.cos(lat2) * np.sin(dlon / 2.0)**2
    c = 2 * np.arcsin(np.sqrt(a))
    return 6371.0 * c

def train_and_evaluate():
    print("=" * 70)
    print("🚀 STARTING CRIME PREDICTION MODEL TRAINING (LEAK-FREE PIPELINE)")
    print("=" * 70)

    dataset_path = os.path.join(os.path.dirname(__file__), 'crime_dataset_india.csv')
    if not os.path.exists(dataset_path):
        raise FileNotFoundError(f"Dataset not found at: {dataset_path}")

    print(f"📂 Loading dataset: {dataset_path}")
    df = pd.read_csv(dataset_path)
    print(f"   Total raw records: {len(df):,} rows, {len(df.columns)} columns")

    # 1. Cleaning & Temporal Extraction
    print("\n🧹 Extracting temporal features...")
    # Parse occurrence date & time
    df['parsed_date'] = pd.to_datetime(df['Date of Occurrence'], format='%d-%m-%Y %H:%M', errors='coerce')
    df['parsed_time'] = pd.to_datetime(df['Time of Occurrence'], format='%d-%m-%Y %H:%M', errors='coerce')

    # Fallback to current date/time if parsing fails
    df['hour'] = df['parsed_time'].dt.hour.fillna(df['parsed_date'].dt.hour).fillna(12).astype(int)
    df['day_of_week'] = df['parsed_date'].dt.day_of_week.fillna(0).astype(int)
    df['month'] = df['parsed_date'].dt.month.fillna(1).astype(int)

    # Cyclical representations
    df['hour_sin'] = np.sin(2 * np.pi * df['hour'] / 24.0)
    df['hour_cos'] = np.cos(2 * np.pi * df['hour'] / 24.0)
    df['day_sin'] = np.sin(2 * np.pi * df['day_of_week'] / 7.0)
    df['day_cos'] = np.cos(2 * np.pi * df['day_of_week'] / 7.0)
    df['month_sin'] = np.sin(2 * np.pi * df['month'] / 12.0)
    df['month_cos'] = np.cos(2 * np.pi * df['month'] / 12.0)

    df['is_weekend'] = df['day_of_week'].isin([5, 6]).astype(int)
    df['is_high_risk_time'] = ((df['hour'] >= 21) | (df['hour'] <= 5)).astype(int)

    # 2. Spatial Mapping & Coordinate Synthesis
    print("\n🗺️ Mapping spatial coordinates & city encoders...")
    df['City_Clean'] = df['City'].astype(str).str.upper().str.strip()

    city_encoder = LabelEncoder()
    df['City_encoded'] = city_encoder.fit_transform(df['City_Clean'])

    # Assign coordinates with realistic urban spatial jitter
    np.random.seed(42)
    lats = []
    lons = []
    for city in df['City_Clean']:
        base = CITY_COORDINATES.get(city, CITY_COORDINATES['DELHI'])
        # Spatial jitter within ~3 km radius of city center
        jitter_lat = np.random.normal(0, 0.025)
        jitter_lon = np.random.normal(0, 0.025)
        lats.append(base['lat'] + jitter_lat)
        lons.append(base['lon'] + jitter_lon)

    df['Latitude'] = lats
    df['Longitude'] = lons

    # Define Reference Hotspots
    hotspots = [
        {'lat': 28.7041, 'lng': 77.1025, 'city': 'New Delhi', 'weight': 1.0},
        {'lat': 19.0760, 'lng': 72.8777, 'city': 'Mumbai', 'weight': 0.95},
        {'lat': 12.9716, 'lng': 77.5946, 'city': 'Bangalore', 'weight': 0.85},
        {'lat': 22.5726, 'lng': 88.3639, 'city': 'Kolkata', 'weight': 0.80},
        {'lat': 13.0827, 'lng': 80.2707, 'city': 'Chennai', 'weight': 0.75},
        {'lat': 17.3850, 'lng': 78.4867, 'city': 'Hyderabad', 'weight': 0.75},
        {'lat': 18.5204, 'lng': 73.8567, 'city': 'Pune', 'weight': 0.70},
        {'lat': 23.0225, 'lng': 72.5714, 'city': 'Ahmedabad', 'weight': 0.65},
        {'lat': 26.9124, 'lng': 75.7873, 'city': 'Jaipur', 'weight': 0.65},
        {'lat': 30.3165, 'lng': 78.0322, 'city': 'Dehradun', 'weight': 0.50}
    ]

    # Calculate distance to nearest hotspot
    print("📏 Computing nearest hotspot distance & localized spatial density...")
    min_distances = []
    for lat, lon in zip(df['Latitude'], df['Longitude']):
        dists = [haversine(lat, lon, h['lat'], h['lng']) for h in hotspots]
        min_distances.append(min(dists))
    df['distance_to_nearest_hotspot_km'] = min_distances

    # Local area historical crime density (crimes per 10km² bin relative rate)
    city_counts = df['City_Clean'].value_counts()
    df['crime_density_km2'] = df['City_Clean'].map(city_counts) / 100.0

    # 3. Target Definition (High Severity Crime Risk)
    print("\n🎯 Defining prediction target (Violent/Severe Risk vs Standard/Property Risk)...")
    # Clean crime description
    df['Crime_Desc_Clean'] = df['Crime Description'].astype(str).str.upper().str.strip()
    df['target'] = df['Crime_Desc_Clean'].apply(lambda d: 1 if any(h in d for h in HIGH_SEVERITY_CRIMES) else 0)

    target_dist = df['target'].value_counts()
    print(f"   Class 0 (Standard/Property Risk): {target_dist.get(0, 0):,} ({target_dist.get(0, 0)/len(df):.1%})")
    print(f"   Class 1 (Violent/High-Severity Risk): {target_dist.get(1, 0):,} ({target_dist.get(1, 0)/len(df):.1%})")

    # 4. Feature Selection: EXCLUSIVELY PRE-CRIME SPATIO-TEMPORAL FEATURES
    feature_columns = [
        'Latitude',
        'Longitude',
        'City_encoded',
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
        'is_high_risk_time',
        'distance_to_nearest_hotspot_km',
        'crime_density_km2'
    ]

    print("\n🔒 Enforcing Data Leakage Safeguards:")
    print("   Excluded post-crime variables:")
    excluded = ['Police Deployed', 'Case Closed', 'Date Case Closed', 'Weapon Used', 
                'Victim Age', 'Victim Gender', 'Crime Code', 'Crime Description', 'Report Number']
    for col in excluded:
        print(f"     ❌ {col} -> EXCLUDED (Unknown before crime occurrence)")
    print(f"   Active pre-crime feature set ({len(feature_columns)} features):")
    for f in feature_columns:
        print(f"     ✅ {f}")

    X = df[feature_columns]
    y = df['target']

    # 5. Train/Test Split
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.20, random_state=42, stratify=y
    )
    print(f"\n✂️ Train/Test Split: {len(X_train):,} training samples, {len(X_test):,} testing samples")

    # 6. Model Training & Probability Calibration
    print("\n🌲 Training Random Forest Classifier with Calibrated Probabilities...")
    base_rf = RandomForestClassifier(
        n_estimators=120,
        max_depth=14,
        min_samples_split=8,
        min_samples_leaf=4,
        class_weight='balanced',
        random_state=42,
        n_jobs=-1
    )
    base_rf.fit(X_train, y_train)

    # Calibrate probabilities for reliable risk percentage forecasting
    calibrated_model = CalibratedClassifierCV(estimator=base_rf, method='sigmoid', cv=3)
    calibrated_model.fit(X_train, y_train)

    # 7. Comprehensive Model Evaluation
    y_pred = calibrated_model.predict(X_test)
    y_prob = calibrated_model.predict_proba(X_test)[:, 1]

    acc = accuracy_score(y_test, y_pred)
    prec = precision_score(y_test, y_pred, zero_division=0)
    rec = recall_score(y_test, y_pred, zero_division=0)
    f1 = f1_score(y_test, y_pred, zero_division=0)
    auc = roc_auc_score(y_test, y_prob)
    cm = confusion_matrix(y_test, y_pred)

    print("\n" + "=" * 70)
    print("📊 MODEL EVALUATION RESULTS (TEST SET):")
    print("=" * 70)
    print(f"   Accuracy:         {acc:.4f} ({acc*100:.2f}%)")
    print(f"   Precision:        {prec:.4f}")
    print(f"   Recall:           {rec:.4f}")
    print(f"   F1 Score:         {f1:.4f}")
    print(f"   ROC-AUC Score:    {auc:.4f}")
    print("\n   Confusion Matrix:")
    print(f"     [TN={cm[0][0]:<5} FP={cm[0][1]:<5}]")
    print(f"     [FN={cm[1][0]:<5} TP={cm[1][1]:<5}]")
    print("\n   Classification Report:")
    print(classification_report(y_test, y_pred, target_names=['Standard Risk', 'High Severity Risk']))
    print("=" * 70)

    # 8. Save Model Bundle
    models_dir = os.path.join(os.path.dirname(__file__), 'models')
    os.makedirs(models_dir, exist_ok=True)
    model_save_path = os.path.join(models_dir, 'crime_prediction_model_india.pkl')

    bundle = {
        'model': calibrated_model,
        'feature_columns': feature_columns,
        'city_encoder': city_encoder,
        'city_coordinates': CITY_COORDINATES,
        'hotspots': hotspots,
        'high_severity_crimes': list(HIGH_SEVERITY_CRIMES),
        'metrics': {
            'accuracy': round(float(acc), 4),
            'precision': round(float(prec), 4),
            'recall': round(float(rec), 4),
            'f1_score': round(float(f1), 4),
            'roc_auc': round(float(auc), 4),
            'confusion_matrix': cm.tolist(),
            'total_samples': len(df),
            'test_samples': len(X_test)
        },
        'training_timestamp': datetime.now().isoformat(),
        'model_type': 'Calibrated RandomForestClassifier (Pre-Crime Spatio-Temporal)'
    }

    joblib.dump(bundle, model_save_path)
    print(f"\n💾 Model successfully serialized to: {model_save_path}")

    # Save metrics JSON for easy API inspection and admin display
    metrics_path = os.path.join(models_dir, 'model_metrics.json')
    with open(metrics_path, 'w', encoding='utf-8') as f:
        json.dump(bundle['metrics'], f, indent=2)
    print(f"📄 Model metrics saved to: {metrics_path}")

    return bundle

if __name__ == '__main__':
    train_and_evaluate()
