# AI-Based Crime Prediction and Emergency Response System (CrimeSafe AI)

[![Python 3.10+](https://img.shields.io/badge/python-3.10+-blue.svg)](https://www.python.org/downloads/)
[![React 18](https://img.shields.io/badge/react-18.2.0-61dafb.svg)](https://react.dev/)
[![Flask 3.0](https://img.shields.io/badge/flask-3.0+-green.svg)](https://flask.palletsprojects.com/)
[![Scikit-Learn](https://img.shields.io/badge/scikit--learn-1.4+-orange.svg)](https://scikit-learn.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

An enterprise-grade, public-safety intelligence and emergency response platform built with **React 18**, **Tailwind CSS**, **Flask**, and **Calibrated Scikit-Learn Random Forests** backed by an authentic **Geospatial Engine (BallTree & Reverse Geocoding)**. The system enables real-time crime risk prediction, multi-scale localized radius analysis (500m, 1km, 3km, 5km), dynamic spatial geofencing, multi-city incident analytics, and rapid emergency dispatch coordination without target data leakage.

---

## 🏛️ System Architecture

```mermaid
flowchart TD
    subgraph Client ["Frontend: React 18 SPA (Port 3000)"]
        UI1["Dashboard & KPI Center"]
        UI2["Crime Prediction Form"]
        UI3["Interactive Leaflet Heatmap"]
        UI4["Emergency SOS & Police Finder"]
        UI5["Crime Analytics & Diurnal Charts"]
        UI6["Admin Console & Dataset Uploader"]
    end

    subgraph API ["Backend: Flask REST API (Port 5000)"]
        R1["/predict-crime"]
        R2["/emergency"]
        R3["/hotspots & /geofences"]
        R4["/api/analytics"]
        R5["/upload (Validation & Ingestion)"]
        R6["/api/model-info & /api/health"]
    end

    subgraph ML ["Machine Learning Pipeline"]
        FE["Pre-Crime Feature Engineering<br/>(Cyclical Time, Density, Spatial Proximity)"]
        CAL["Probability Calibration<br/>(CalibratedClassifierCV Sigmoid)"]
        RF["Random Forest Classifier (100 Estimators)"]
        DECAY["Spatial Hotspot Decay<br/>(e^(-d / 3.0))"]
    end

    subgraph Data ["Data Layer"]
        NCRB["Indian Crime Dataset (40,160 Records)"]
        HOT["15 Spatial Clusters (Delhi, Mumbai, etc.)"]
        GEO["10 Dynamic Geofenced Polygons/Circles"]
    end

    Client -->|Axios JSON Requests| API
    R1 --> FE --> RF --> CAL --> DECAY --> R1
    R2 --> HOT
    R3 --> GEO
    R4 --> NCRB
    R5 --> NCRB
```

---

## ⚡ Key Features

1. **Leak-Free Predictive Pipeline**:
   - Strictly excludes post-crime variables (`Police Deployed`, `Case Closed`, `Weapon Used`, `Victim Demographics`, `Crime Description` in $X$).
   - Computes risk likelihood using only pre-crime spatio-temporal inputs: Latitude, Longitude, City, Hour $\sin/\cos$, Day $\sin/\cos$, Month $\sin/\cos$, weekend flags, late-night vulnerability window, spatial crime density, and proximity to historical hotspots.

2. **Calibrated Probability Estimation**:
   - Leverages `CalibratedClassifierCV` with sigmoid calibration over a balanced multi-class baseline, augmented by continuous exponential distance decay to active high-intensity crime zones.

3. **Public-Safety GovTech Dashboard**:
   - Built with Tailwind CSS and a clean navy/slate public sector palette.
   - 7 dedicated, fully responsive pages:
     - `/` - **Dashboard**: KPI summary cards, live operational status, quick actions, mini-heatmap.
     - `/predict` - **Crime Prediction**: City selector, GPS coordinate detector, time picker, probability gauge, risk factor breakdown, actionable advisories.
     - `/heatmap` - **Crime Heatmap**: Full-height Leaflet cartography, regional focus switcher, circle risk overlays, custom SVG markers (zero broken image links).
     - `/emergency` - **Emergency Response**: Prominent SOS beacon, geolocation verification, nearest police precincts sorted by Haversine distance, click-to-call direct phone links, and official Indian national helpline numbers (112, 100, 1091, 1930, 108).
     - `/analytics` - **Crime Analytics**: Category breakdown doughnut, 24-hour diurnal incident curves, day-of-week bar charts, and city safety ranking tables.
     - `/admin` - **Admin Panel**: Passkey protected console (`crimesafe-admin-secret-2026`), secure CSV dataset uploader with schema validation, model metadata inspector.
     - `/about` - **About & Ethics**: Methodological documentation, feature engineering transparency, and Responsible AI governance charter.

4. **100% Verified Backend Test Suite**:
   - 10 automated integration tests covering every API route (`test_api.py`).

---

## 📂 Project Structure

```
Crime Prediction/
├── backend/
│   ├── models/
│   │   ├── crime_prediction_model_india.pkl  # Trained calibrated model bundle
│   │   └── model_metrics.json               # Evaluated out-of-sample metrics
│   ├── data/
│   │   └── crime_dataset_india.csv          # 40,160 multi-city historical records
│   ├── uploads/                             # Secure directory for uploaded datasets
│   ├── simple_app.py                        # Main Flask REST application server
│   ├── train_model.py                       # Leak-free ML training and calibration script
│   ├── test_api.py                          # 10-suite unit & integration test runner
│   ├── config.py                            # Environment settings and API configuration
│   ├── api_integrations.py                  # Real-time weather, news & geocoding integrations
│   ├── data_pipeline.py                     # Real-time data pipeline & risk blend engine
│   ├── notifications.py                     # Push notification service handler
│   └── requirements.txt                     # Backend dependencies
│
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── Dashboard.js                 # KPI summary & operational center
│   │   │   ├── PredictionForm.js            # Spatio-temporal prediction form & gauge
│   │   │   ├── CrimeHeatmap.js              # Full-screen interactive Leaflet map
│   │   │   ├── EmergencyResponse.js         # SOS beacon & nearest police station finder
│   │   │   ├── CrimeAnalytics.js            # Incident analytics & diurnal curves
│   │   │   ├── AdminPanel.js                # Protected dataset upload & model inspector
│   │   │   ├── About.js                     # Methodology, architecture & ethics charter
│   │   │   └── CrimeCharts.js               # Reusable Chart.js components
│   │   ├── App.js                           # Navigation topbar, mobile drawer & routing
│   │   ├── index.css                        # GovTech design system & Leaflet utilities
│   │   └── index.js                         # React DOM bootstrap
│   ├── public/                              # HTML template & web assets
│   ├── .env                                 # REACT_APP_API_URL=http://127.0.0.1:5000
│   ├── tailwind.config.js                   # Tailwind color extensions
│   └── package.json                         # Frontend dependencies & build scripts
│
├── start.bat                                # One-click Windows startup script
├── audit_report.md                          # Comprehensive pre-task architectural audit report
└── README.md                                # Platform documentation
```

---

## 🚀 Quick Start Guide (Windows / Linux / macOS)

### Prerequisites
- **Python 3.10+**
- **Node.js 18+** & **npm**

### 1. One-Click Startup (Windows)
Double-click `start.bat` in the root folder. It activates the Python virtual environment, launches Flask on `http://127.0.0.1:5000`, and launches the React dashboard on `http://localhost:3000`.

---

### 2. Manual Installation & Execution

#### A. Backend Setup
```bash
# Navigate to backend directory
cd backend

# Create virtual environment
python -m venv venv

# Activate virtual environment
# Windows:
venv\Scripts\activate
# Linux/macOS:
source venv/bin/activate

# Install dependencies
pip install -r requirements.txt

# (Optional) Retrain leak-free model from scratch
python train_model.py

# Run backend test suite (100% pass verification)
python test_api.py

# Start Flask server
python simple_app.py
```
*Backend runs at `http://127.0.0.1:5000`.*

#### B. Frontend Setup
```bash
# Navigate to frontend directory in a separate terminal
cd frontend

# Install npm packages
npm install

# Start React development server
npm start
```
*Frontend runs at `http://localhost:3000`.*

---

## 🧪 Model Performance & Diagnostics

Evaluated strictly on pre-crime features using both **Temporal Holdout** (Train on 2020-2023, Test on 2024 holdout) and **Spatial GroupKFold Cross-Validation** across cities:

| Evaluation Strategy | Metric | Evaluated Score | Methodological Notes |
| :--- | :--- | :--- | :--- |
| **Temporal Holdout (2024)** | **Model Type** | `CalibratedClassifierCV(RandomForestClassifier)` | 100 Trees, Sigmoid Calibration |
| **Temporal Holdout (2024)** | **Features Count** | 21 Spatio-Temporal Features | 0 Post-Crime Features (strict leakage prevention) |
| **Temporal Holdout (2024)** | **Test Accuracy** | **58.78%** | Multi-class holdout accuracy on future 2024 data |
| **Temporal Holdout (2024)** | **ROC-AUC** | **0.5208** | Statistically honest temporal ranking discrimination |
| **Temporal Holdout (2024)** | **PR-AUC** | **0.4275** | Precision-Recall AUC on out-of-sample holdout |
| **Temporal Holdout (2024)** | **Brier Score** | **0.2418** | Well-calibrated probabilistic confidence scores |
| **Spatial 5-Fold GroupKFold** | **Mean Accuracy** | **50.46% ± 1.45%** | Cross-validation holding out unseen cities |
| **Spatial 5-Fold GroupKFold** | **Mean ROC-AUC** | **0.5001 ± 0.0053** | Honest spatial generalization metric |
| **Spatial 5-Fold GroupKFold** | **Mean PR-AUC** | **0.4246 ± 0.0116** | Precision-Recall baseline across city clusters |

> [!NOTE]
> **Synthetic Dataset Uniformity & Target Leakage Prevention:**
> The underlying dataset has an approximately uniform distribution of ~1,900 incidents across 21 crime types. Any model claiming 95-99% accuracy on this dataset was suffering from target data leakage (e.g. using `Crime Description`, `Police Deployed`, or `Case Closed` to predict crime severity). Our pipeline enforces leak-free, reproducible evaluations using only information knowable *before* a future event.

---

## 📡 API Reference

### 1. Localized Crime Prediction
- **`POST /predict-crime`**
  - **Payload**:
    ```json
    {
      "latitude": 28.6315,
      "longitude": 77.2167,
      "accuracy": 15.0,
      "hour": 22,
      "day_of_week": 5,
      "month": 11
    }
    ```
  - **Success Response (In Coverage)**:
    ```json
    {
      "success": true,
      "is_sufficient": true,
      "data_coverage": "HIGH",
      "prediction": {
        "probability": 93.46,
        "risk_level": "High Risk",
        "color": "red",
        "alert": true,
        "recommendations": ["..."],
        "crime_type_probabilities": { "THEFT": 0.32, "ASSAULT": 0.24, ... }
      },
      "resolved_location": {
        "locality": "Connaught Place",
        "district": "New Delhi",
        "city": "New Delhi",
        "state": "Delhi",
        "country": "India",
        "consistent": true
      },
      "local_crime_summary": {
        "total_incidents_in_5km": 2056,
        "nearest_crime_distance_km": 0.009,
        "counts_by_radius": { "500m": 95, "1km": 462, "3km": 1120, "5km": 2056 }
      },
      "disclaimer": "⚠️ Prediction ≠ Accusation..."
    }
    ```
  - **Fallback Response (Outside Historical Data Coverage)**:
    ```json
    {
      "success": true,
      "is_sufficient": false,
      "data_coverage": "INSUFFICIENT",
      "message": "Insufficient historical crime data for a reliable localized estimate.",
      "prediction": {
        "risk_level": "Insufficient Data",
        "probability": 0.0,
        "color": "gray"
      }
    }
    ```

### 2. Reverse Geocoding & Administrative Validation
- **`POST /api/reverse-geocode`**
  - **Payload**: `{"latitude": 19.0760, "longitude": 72.8777}`
  - **Response**: Resolves locality, district, city, state, country with administrative boundary consistency validation (via OpenStreetMap Nominatim with offline spatial index fallback).

### 3. Multi-Scale Local Crime Summary
- **`POST /api/local-crime-summary`**
  - **Payload**: `{"latitude": 12.9716, "longitude": 77.5946}`
  - **Response**: Returns sub-millisecond geodesic counts and incident densities across 500m, 1km, 3km, and 5km radii, violent crime tallies, and nearest incident records via `sklearn.neighbors.BallTree`.

### 4. Emergency Response & Precinct Dispatch
- **`POST /emergency`**
  - **Payload**: `{"latitude": 28.6139, "longitude": 77.2090}`
  - **Response**: Returns nearest police precincts sorted by Haversine distance, with direct telephone lines, address, and Indian national helplines (112, 100, 1091, 1930, 108).

### 3. Spatial Hotspots & Geofencing
- **`GET /hotspots`**: Returns verified crime concentration nodes across major Indian metropolitan centers.
- **`GET /geofences`**: Returns active circular and polygon geofences with risk levels and active surveillance hours.
- **`POST /check-geofence-entry`**: Evaluates whether coordinates fall inside an active high-risk geofence.

### 4. Intelligence & Operations
- **`GET /api/analytics`**: Aggregate counts by crime category, 24-hour diurnal distributions, day-of-week trends, and city safety rankings.
- **`GET /api/model-info`**: Real-time inspection of feature lists, out-of-sample metrics, and leakage prevention status.
- **`GET /api/health`**: Service operational health and model loading state.
- **`POST /upload`**: Secure dataset upload with CSV schema validation (max 10MB, restricted to `.csv`).

---

## 🔒 Security & Privacy

- **Input Validation**: Strict type-checking and coordinate bounds enforcement ($-90 \le \text{lat} \le 90$, $-180 \le \text{lng} \le 180$).
- **File Upload Security**: Enforces `secure_filename`, strictly restricts file extensions to `.csv`, caps file payloads at 10 MB, and validates CSV structure prior to persistence.
- **Admin Access Protection**: Administrative endpoints and dataset updates require authorization passkeys (`X-Admin-Key`).
- **Data Privacy**: No citizen PII is collected or persisted during risk prediction; coordinates are processed ephemerally.

---

## ⚖️ Ethical Governance Charter

**Prediction ≠ Accusation.** Crime predictions generated by this platform are probabilistic estimates derived from historical incident distributions and spatial proximity. They are intended solely for safety planning, situational awareness, and civic resource deployment. No individual or demographic group is singled out or profiled.

---

## 👨‍💻 License & Author

Developed for public safety advancement and responsible AI deployment. Released under the [MIT License](LICENSE).

