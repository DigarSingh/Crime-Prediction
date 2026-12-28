# CrimeSafe AI v3.1 — Public Safety Intelligence & Emergency Response

[![CI](https://github.com/DigarSingh/Crime-Prediction/actions/workflows/ci.yml/badge.svg)](https://github.com/DigarSingh/Crime-Prediction/actions/workflows/ci.yml)
[![Live Frontend](https://img.shields.io/badge/Live%20App-Vercel-175c76?logo=vercel&logoColor=white)](https://crime-prediction-india.vercel.app)
[![Backend API](https://img.shields.io/badge/API-Render-186954?logo=render&logoColor=white)](https://crimesafe-backend.onrender.com/api/health)
[![Model Release](https://img.shields.io/badge/Model-v3.1.0-11222b?logo=github&logoColor=white)](https://github.com/DigarSingh/Crime-Prediction/releases/tag/v3.1.0)
[![npm prod audit](https://img.shields.io/badge/npm%20prod%20audit-0%20vulns-186954)](https://github.com/DigarSingh/Crime-Prediction)

**Live Demo:** https://crime-prediction-india.vercel.app · **API Health:** https://crimesafe-backend.onrender.com/api/health · **Ensemble Report:** https://crimesafe-backend.onrender.com/api/ncrb/ensemble-report

Transparent, privacy-first public-safety analytics, multi-scale BallTree geospatial risk estimation, official NCRB hybrid ensemble forecasting, deterministic safe-corridor routing, and bilingual emergency precinct lookup for Indian cities.

---

## Architecture Overview

```mermaid
flowchart LR
    UI["React 18 + Vite 6 + Tailwind SPA\n(Light / Night Watch · EN/HI · PWA)"] -->|Axios JSON + HttpOnly Session| API["Flask 3.1 App Factory\n(8 Blueprints + Rate Limiter)"]
    API --> DB[("SQLAlchemy 2.0\nSQLite local / PostgreSQL prod")]
    API --> GEO["BallTree Geospatial Engine\n(500m / 1km / 3km / 5km + Nominatim cache)"]
    API --> ML["Leak-Free ML Service\n(Calibrated LogReg + Ridge Volume)"]
    API --> NCRB["NCRB Hybrid Ensemble Service\n(OOF SLSQP Weighted + Live What-If)"]
    API --> RTE["Deterministic Route Scorer\n(OSRM / Local Geodesic)"]
    GEO --> CSV[("processed_crime_data_india.csv\n40,980 rows (40,160 base + 820 DDN ext.)")]
    NCRB --> NCRBDATA[("ncrb_district_2017_2022.csv\n4,408 rows · 36 states · 799 districts")]
```

### Key Highlights (v3.1 Audit, Official NCRB Data & Hybrid Ensemble)
- **Modular Flask 3.1 Backend (`backend/app_pkg/`)**: 8 Blueprints (`health`, `prediction`, `spatial`, `emergency`, `analytics`, `preferences`, `admin`, `ncrb`), SQLAlchemy 2.0 persistence (reports, SOS logs, prediction history, saved locations, uploads, admin users/sessions, audit logs, police station directory), security headers, sliding-window rate limiting, restricted CORS, and non-blocking background scheduler.
- **Zero Hardcoded Secrets & Real Auth**: Removed the `X-Admin-Key` header-omission bypass and client-side hardcoded passwords (`crimesafe-admin-secret-2026`, `admin123`). Admin Console uses scrypt-hashed server credentials + SHA-256-hashed opaque DB session tokens in HttpOnly cookies.
- **Official NCRB ETL & Hybrid Ensemble Learning**: Cleaned official NCRB district archives (`2017–2022`, 25 categories, 4,408 merged district-year rows across 36 states/UTs + `2001–2014` IPC historical panel of 10,186 rows, skipping duplicate `archive (4)`). Replaced random K-fold panel leakage with **Expanding-Window Temporal CV** (`[2018]→2019`, `[2018–19]→2020`, `[2018–20]→2021`), benchmarked 8 regressors + 6 classifiers across Equal Mean, OOF-Weighted SLSQP, Stacking Meta-Learner, and Temporal 2021 Blending, and deployed the auto-selected unified bundle (`models/ncrb_hybrid_ensemble.pkl`, `29.1 MB`, SHA-256 verified) with live scenario inference (`POST /api/ncrb/predict`).
- **Rebuilt Legacy Dataset & Honest ML Benchmarks**: Fixed the `MM-DD-YYYY` date-parsing bug that corrupted **24,320 / 40,160 rows (60.6%)** into `2022-01-01`; removed Dehradun's biased 9-crime sample; eliminated future BallTree leakage; removed all hardcoded fake analytics (`99.02%` accuracy, fake hourly curve, `random.uniform` route scores); benchmarked 6 classifiers + 4 daily-volume regressors against Dummy baselines.
- **Civic Gazette Operations Atlas UI (Vite + PWA + Bilingual Emergency):** Migrated from deprecated Create React App (`react-scripts@5.0.1`) to **Vite 6 + Vitest 3 + Playwright** (`1,322` dead packages removed; production `npm audit --omit=dev` dropped from `76` → **`0`** after upgrading to `react-router-dom` v7; main entry chunk shrunk from `78.83 kB` → `26.88 kB` gzipped). Includes deep pine-slate navigation rail, Daylight & Night Watch themes, `Public Sans` + `JetBrains Mono`, offline 36-state/UT **India Choropleth Risk Map**, **side-by-side district comparison (up to 3)**, `/ncrb` live hybrid ensemble what-if simulator, **English / Hindi (`EN | हिं`) emergency toggle**, and offline shell service worker (`sw.js`).

---

## Official NCRB Hybrid Ensemble Benchmarks (`2022` Untouched Holdout, `n=733`)

> **CV Audit Finding:** Random `StratifiedKFold` leaked same-district records across panel years (`2018–2021`), causing boosting trees to memorize COVID-19 shocks (`OOF RMSE 0.4055` → `Test R²(log) 0.8961`, `PI90 83.8%`, `34.14 MB`). Switching to strictly causal **Expanding-Window Temporal CV**, dropping arbitrary integer `state_code`, and pruning zero-weight learners boosted true `2022` generalization while shrinking the bundle by 46%.

### Task 1 — Next-Year District Volume Regression (`log1p` scale)
| Strategy / Model | Temporal OOF RMSE | Test `R² (log)` | Test `R² (raw)` | Test `MAE` | Within ±25% |
|---|---|---|---|---|---|
| **Weighted Ensemble (OOF SLSQP)** *(Selected)* | **0.5269** | **0.9228** | **0.7832** | **623.6** | **59.2%** |
| Temporal Blending (`2021` val) | 0.5274 | 0.9219 | 0.7641 | 634.1 | 58.8% |
| Equal Mean Ensemble | 0.5285 | 0.9196 | 0.7527 | 645.0 | 60.0% |
| Stacking Meta-Learner (`RidgeCV`) | 0.5311 | 0.9195 | 0.8015 | 616.5 | 57.4% |
| Best Individual (`ExtraTrees`) | 0.5315 | 0.9222 | 0.7986 | 617.8 | 59.6% |
| `RandomForest` | 0.5341 | 0.9122 | 0.7880 | 645.2 | 57.4% |
| `XGBoost` | 0.5395 | 0.9135 | 0.6442 | 700.5 | 57.0% |
| `HistGB` | 0.5422 | 0.9156 | 0.7084 | 680.9 | 57.4% |
| `Huber` | 0.5483 | 0.9228 | 0.7764 | 617.1 | 59.1% |
| Naive Persistence (`lag_1`) | 0.5719 | 0.8975 | 0.6035 | 722.6 | 59.8% |
| `MLP` *(Excluded from voting)* | 0.6093 | 0.8471 | -0.1305 | 1061.0 | 46.4% |

- **Learned OOF SLSQP Weights:** `ExtraTrees 49.4%`, `Huber 28.6%`, `HistGB 16.9%`, `RandomForest 2.8%`, `XGBoost 2.3%` (Δ OOF RMSE vs best individual: `-0.0046`).
- **Distribution-Shift-Safe Mondrian 90% PI actual 2022 coverage:** **`87.0%`** (up from `85.3%` global and `83.8%` random K-fold; strata `Low 97.7% / Medium 86.9% / High 79.4%`).
- **Task 4 — Category-Head Temporal-CV Ensembles (vs single `RidgeCV` on 2022 holdout):**
  - `Violent`: `0.9412 → 0.9459` (`+0.0047`, `MAE 81.7`)
  - `Women & Child`: `0.9473 → 0.9504` (`+0.0031`, `MAE 147.7`)
  - `Cyber & Financial`: `0.8754 → 0.8790` (`+0.0036`, `MAE 161.6`)
  - `Property`: `0.8716 → 0.8796` (`+0.0080`, `MAE 12.3`)
- **Artifact & Latency:** `29.1 MB` (`compress=5`, includes Task 4 category ensembles), cold load `1,006 ms`, warmed-up single-district p50/p95 `53.4 / 61.0 ms`, batch 733 districts `85.8 ms`.

### Task 2 — 3-Class Risk Tier Classification (`Low` / `Medium` / `High`)
| Strategy / Model | Temporal OOF Log-Loss | Test Acc | Macro-F1 | ROC-AUC | ECE | Brier |
|---|---|---|---|---|---|---|
| **Weighted Soft Voting (OOF SLSQP)** *(Selected)* | **0.4276** | **81.86%** | **0.8195** | **0.9429** | **0.0243** | **0.2592** |
| Temporal Blending (`2021` val) | 0.4290 | 81.72% | 0.8179 | 0.9427 | 0.0234 | 0.2596 |
| Best Individual (`XGBoost`) | 0.4313 | 81.72% | 0.8181 | 0.9418 | 0.0306 | 0.2655 |
| `ExtraTrees` | 0.4344 | 82.13% | 0.8219 | 0.9436 | 0.0231 | 0.2558 |
| Equal Soft Voting | 0.4367 | 81.31% | 0.8140 | 0.9414 | 0.0207 | 0.2634 |
| Stacking Meta-Learner (`LogReg`) | 0.4541 | 81.31% | 0.8138 | 0.9392 | 0.0411 | 0.2716 |
| Persistence (`lag_1` tier) | — | 81.17% | 0.8115 | — | — | — |

- **Learned OOF Soft-Vote Weights:** `XGBoost 41.3%`, `ExtraTrees 35.8%`, `HistGB 12.6%`, `RandomForest 10.4%` (Δ OOF Log-Loss vs best individual: `-0.0037`).
- **Task 3 — Binary High-Risk Detector (Top 25%, `≥2,208.5` cases/yr):** OOF-weighted soft vote (`0.47 ExtraTrees + 0.39 XGBoost + 0.10 LogReg + 0.04 HistGB`) → **`ROC-AUC 0.9464`**, **`Acc 87.04%`**, `F1 0.769`, `Brier 0.0866`, `ECE 0.0453`.
- **Independent 14-Year IPC Validation (`2001–2012 → 2013–2014`):** `HistGB R²(log) 0.9734` (`86.4%` within ±25%), 3-Class Tier `Acc 92.38%`, `ROC-AUC 0.9877`.

---

## Legacy Synthetic Dataset Audit (Before vs After Rebuild)

| Aspect | Before Rebuild | After Rebuild (Leak-Free) |
|---|---|---|
| Raw `Date of Occurrence` unparsed rows | **24,320 / 40,160 (60.6%)** silently set to `2022-01-01` | **0 / 40,160** (proper `MM-DD-YYYY HH:MM` parse) |
| Dehradun violent-crime share bias | `18.9%` (9 hardcoded categories) | `46.0%` vs `42.9%` base (unbiased sample, flagged `is_synthetic_extension=1`) |
| BallTree CV leakage | Computed over all years before split | Built strictly inside each train split / CV fold |
| Model bundle size | `34.3 MB` | **`0.01 MB`** (compressed `LogisticRegression` calibrated bundle) |
| Task A: Violent-share temporal ROC-AUC | `0.5208` (inflated by bug + leakage) | **`0.4939`** (honest; matches Dummy prior `Brier = 0.2448`) |
| Task A: Reported `/statistics` accuracy | `99.02%` (hardcoded fake) | **`57.22%`** actual holdout (prior-class baseline) |
| Task B: Daily city volume forecast (Ridge vs Dummy) | Not modeled | **`MAE = 0.6546, RMSE = 0.8832, R² = 0.4281`** vs Dummy `R² = 0.0000` |

> **Dataset Transparency:** `crime_dataset_india.csv` (40,160 rows, 29 cities, `2020-01-01` to `2024-07-31`) is a synthetic benchmark with one record/hour and statistically uniform categories (`χ² p = 0.93`), hours (`p = 0.35`), and weekdays (`p = 1.00`). Coordinates are synthetically dispersed (`σ ≈ 550 m`) around real municipal locality centroids. Only city incident volumes carry meaningful predictive signal.

---

## Local Development Setup

### Prerequisites
- Python 3.10+
- Node.js 18+ and npm

### 1. Backend
```bash
cd backend
python -m venv venv
# Windows: venv\Scripts\activate   |   Linux/macOS: source venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env
# Optional: set ADMIN_PASSWORD (or ADMIN_PASSWORD_HASH) in backend/.env to unlock /admin
python create_spatial_crime_dataset.py   # regenerates processed CSV (idempotent)
python train_model.py                    # benchmarks legacy spatial model bundle + metrics JSON
python build_ncrb_dataset.py             # cleans official NCRB archives (read-only DataSets/)
python train_hybrid_ensemble.py          # trains temporal-CV hybrid ensemble + 2023 forecasts
python app.py                            # http://127.0.0.1:5000
```

### 2. Frontend
```bash
cd frontend
cp .env.example .env
npm install
npm start                                # http://127.0.0.1:3000
```

> On Windows, you can also run `start.bat` from the project root after creating `backend/venv` and installing dependencies.

---

## Docker & Cloud Production Deployment

### Local Docker Compose
```bash
cp .env.example .env
# Edit .env: set strong POSTGRES_PASSWORD, SECRET_KEY, and ADMIN_PASSWORD_HASH
docker compose up --build -d
```

- Frontend (Nginx + Vite `dist/`): `http://127.0.0.1:3000` (`74.9 MB`)
- Backend (Gunicorn + `xgboost-cpu` + PostgreSQL 16): `http://127.0.0.1:5000/api/health` (`940 MB`)

### Cloud Hosting (Vercel + Render)
- **Frontend:** Import `frontend/` into Vercel (configured via `frontend/vercel.json`) and set `VITE_API_URL` to your deployed backend URL.
- **Backend + PostgreSQL:** Deploy `render.yaml` Blueprint on Render; set `CORS_ORIGINS` (your Vercel URL) and `ADMIN_PASSWORD_HASH` (via `werkzeug.security.generate_password_hash`).
- **Cloud Model Bundle (`ncrb_hybrid_ensemble.pkl`):** Upload `backend/models/ncrb_hybrid_ensemble.pkl` (`29.1 MB`, gitignored) to a GitHub Release or HTTPS object store, then set:
  - `ENSEMBLE_MODEL_URL=https://.../ncrb_hybrid_ensemble.pkl`
  - `ENSEMBLE_MODEL_SHA256=f007e7b7f34151b9eceb07f5a958cbd968b325ae35fc19bb5b48fa6bd3c60a8a`
  - Startup downloads over HTTPS with a 100 MB cap and verifies SHA-256 before unpickling (CSV analytics stay online even if omitted).

### Permanent Database & Uptime Monitoring
- **Database persistence (avoid Render 30-day free Postgres expiry):** Create a permanent free PostgreSQL database on [Neon](https://neon.tech) or [Supabase](https://supabase.com), copy its `postgres://...` connection string, and update `DATABASE_URL` in Render → `crimesafe-backend` → **Environment** (`app_pkg/db.py` normalizes `postgres://` and `postgresql://` to `postgresql+psycopg2://` automatically). Alternatively, upgrade `crimesafe-db` on Render before day 30.
- **Free uptime alerts:** Add an HTTP/Keyword monitor in [UptimeRobot](https://uptimerobot.com) or [Better Stack](https://betterstack.com/uptime) targeting `https://crimesafe-backend.onrender.com/api/health` (interval `5 min`, expected status `200`, keyword `"healthy"`).

---

## Running Tests & Linting

```bash
# Backend (ruff + pytest: API, security/OWASP, geospatial, ML integrity)
cd backend
ruff check .
pytest -v

# Frontend (Vitest unit tests + Playwright E2E + Vite production build)
cd frontend
npm test
npm run build
npm run test:e2e   # requires backend on :5000 and frontend on :3000
```

---

## Key API Endpoints

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/health`, `/api/data-sources`, `/api/pipeline-status` | Public | Operational status & source metadata |
| `POST` | `/predict-crime` | Public (rate-limited) | Localized risk score, BallTree counts, factors, uncertainty, `Insufficient Data` refusal |
| `GET` | `/api/predictions`, `/api/predictions/export` | Public (client-scoped) | Persistent lookup history & CSV export |
| `GET` | `/api/search-location?q=` | Public | Indexed 144 localities + Nominatim place search |
| `POST` | `/api/reverse-geocode`, `/api/local-crime-summary` | Public | Cached geocoding & multi-scale radius stats |
| `POST` | `/api/safe-route` | Public | Deterministic OSRM / local geodesic hotspot-scored corridors |
| `GET` | `/hotspots`, `/geofences` | Public | Dataset-backed 30 city hotspots & dynamic geofences |
| `POST` | `/check-geofence-entry` | Public | Geofence collision & DB-backed alert throttling |
| `POST` | `/emergency`, `/api/sos`, `/api/report-incident` | Public (rate-limited) | Verified station lookup, persistent SOS logging, anonymous reports |
| `GET` | `/api/police-stations`, `/api/user-reports` | Public | Precinct directory & submitted reports |
| `GET` | `/statistics`, `/api/statistics`, `/api/analytics`, `/api/analytics/export`, `/api/model-info` | Public | Real dataset analytics, CSV export, full ML benchmark JSON |
| `GET/POST/DELETE` | `/api/saved-locations` | Public (client-scoped) | Favorite locations CRUD |
| `GET` | `/api/ncrb/overview`, `/api/ncrb/states`, `/api/ncrb/districts`, `/api/ncrb/district/<s>/<d>`, `/api/ncrb/lookup`, `/api/ncrb/historical` | Public | Official NCRB records (2017–2022 & 2001–2014) + 2023 forecasts |
| `GET` | `/api/ncrb/metrics`, `/api/ncrb/ensemble-report`, `/api/ncrb/export` | Public | Full Temporal-CV ensemble benchmarks, diversity matrices, CSV export |
| `POST` | `/api/ncrb/predict` | Public (rate-limited) | Live hybrid ensemble what-if inference with base-model breakdown & latency |
| `POST` | `/api/auth/login`, `/api/auth/logout`, `GET /api/auth/status`, `/api/auth/me` | Public / Session | Scrypt login, HttpOnly cookie session management |
| `GET` | `/api/admin/overview`, `/api/admin/audit-logs` | Admin | Reports, SOS, uploads, and audit log viewer |
| `PATCH` | `/api/admin/reports/<id>`, `/api/admin/sos/<id>` | Admin | Report moderation & SOS lifecycle status |
| `POST` | `/upload` / `/api/upload` | Admin | Validated CSV ingestion (UTF-8, 10 MB cap, safe path) |

---

## Ethics & Privacy Charter

**Prediction does not equal accusation.** Risk estimates are probabilistic summaries of historical incident density for situational safety planning. No citizen PII is stored for risk queries, and no live police dispatch CAD webhook is attached — call **112** for active physical emergencies.
