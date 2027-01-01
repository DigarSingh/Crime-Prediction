# CrimeSafe AI v3.4 — Public Safety Intelligence & Emergency Response

[![CI](https://github.com/DigarSingh/Crime-Prediction/actions/workflows/ci.yml/badge.svg)](https://github.com/DigarSingh/Crime-Prediction/actions/workflows/ci.yml)
[![GitHub Pages](https://img.shields.io/badge/Live%20App-GitHub%20Pages-175c76?logo=github&logoColor=white)](https://digarsingh.github.io/Crime-Prediction/)
[![Live Frontend](https://img.shields.io/badge/Live%20App-Vercel-175c76?logo=vercel&logoColor=white)](https://crime-prediction-india.vercel.app)
[![Backend API](https://img.shields.io/badge/API-Render-186954?logo=render&logoColor=white)](https://crimesafe-backend.onrender.com/api/health)
[![Database](https://img.shields.io/badge/DB-Neon%20Postgres%2018-00e599?logo=postgresql&logoColor=11222b)](https://neon.tech)
[![Model Release](https://img.shields.io/badge/Model-v3.1.0-11222b?logo=github&logoColor=white)](https://github.com/DigarSingh/Crime-Prediction/releases/tag/v3.1.0)

**Live Demo:** https://crime-prediction-india.vercel.app · **API Health:** https://crimesafe-backend.onrender.com/api/health · **Neon Edge Health:** https://crime-prediction-india.vercel.app/neon-api/health · **Ensemble Report:** https://crimesafe-backend.onrender.com/api/ncrb/ensemble-report

Transparent, privacy-first public-safety analytics, multi-scale BallTree geospatial risk estimation, official NCRB hybrid ensemble forecasting, deterministic OSRM safe-corridor routing, **10-language Indian UI**, **Neon Cloud platform integration**, and verified emergency precinct lookup for Indian cities.

---

## Journey Guardian preview

Open [the route planner](http://127.0.0.1:3000/safe-route) after starting the web and API servers. See the [journey setup and test guide](docs/JOURNEY_GUARDIAN.md) for Android, sharing, notifications and offline access.

The planner preserves the road provider’s order. Street safety ratings are unavailable because the historical dataset uses simulated locations. Counts of nearby verified submissions appear separately. The legacy response key `safest_route` identifies the first option and `safety_score` is null.

## Architecture Overview (v3.4)

```mermaid
flowchart LR
    UI["React 18 + Vite 6 + Tailwind SPA\n(10 Indian Langs · 5 Basemaps · PWA v2)"] -->|Axios JSON + HttpOnly / Bearer| API["Flask 3.1 API (Render)\n(8 Blueprints + Rate Limiter)"]
    UI -->|Same-Origin /neon-api & /neon-auth| EDGE["Vercel Rewrites"]
    UI -.->|WSS live push / 15s fallback| RT["Neon Realtime"]
    EDGE --> FN["Neon Function: safetyapi\n(Node 24 · pg + attachDatabasePool)"]
    API -->|Pooled DATABASE_URL / Direct DDL| PG[("Neon PostgreSQL 18.7\n12 Tables · GIN FTS Index")]
    FN --> PG
    FN --> AUTH["Neon Auth (Better Auth + JWKS)"]
    FN --> AI["Neon AI Gateway\n(77 catalog models)"]
    CRON["Neon Schedule Trigger\n(0 3 * * 1 UTC)"] --> FN
    API --> GEO["BallTree Geospatial Engine\n(500m / 1km / 3km / 5km)"]
    API --> NCRB["NCRB Hybrid Ensemble\n(OOF SLSQP + Live What-If)"]
    API --> RTE["OSRM / Local Geodesic Router"]
```

### Key Highlights (v3.1 – v3.4)
- **Full Neon Cloud Integration (`neon.ts`, `functions/safetyapi.ts`)**: Pooled vs direct (`DATABASE_URL_UNPOOLED`) PostgreSQL 18.7 connection management (`12` tables + `idx_police_stations_fts` GIN index), Node 24 serverless Function with `pg` + `attachDatabasePool`, **Neon Realtime** live query sealing with visibility-aware `15s` same-origin proxy fallback, additive **Neon Auth** citizen sessions (cross-device `citizen_watchlist`), **Neon AI Gateway** contextual brief/triage endpoints, and a live weekly **Neon Function Trigger** (`weekly-safety-digest`, `0 3 * * 1` UTC).
- **ISP-Resilient Same-Origin Proxying (`frontend/vercel.json`)**: `/neon-api/*` and `/neon-auth/*` rewrite through Vercel to `safetyapi` so visitors on networks whose DNS blocks `*.aws.neon.tech` stay online with zero browser changes.
- **10 Major Indian Languages (`frontend/src/i18n/`)**: Native-script switcher across desktop sidebar, mobile header, and Emergency page (`en`, `hi`, `bn`, `mr`, `ta`, `te`, `gu`, `kn`, `pa`, `ml`) with persistent `localStorage` and `<html lang>`.
- **Full Map Controls & 5 Key-Free Basemaps (`MapHelpers.js`)**: Zoom `+/-`, **Locate Me** (GPS + accuracy circle), **Reset View**, **Fullscreen**, metric **Scale Bar**, **5 watermark-free basemaps** (`Street`, `Light`, `Dark` via OSM CSS filters, `Satellite` via Esri, `Terrain` via OpenTopoMap), overlay toggles (`Geofences`, `Verified Reports`, `Include pending`, `Police Stations`), and **free-text / pick-on-map Safe Route Planner** with nearby corridor police stations.
- **Offline-Safe Network-First PWA (`frontend/public/sw.js` v2)**: Network-first HTML navigations ensure deployments appear immediately while excluding `/api/`, `/neon-api/`, and `/neon-auth/` from cache.
- **Cross-Origin Admin Auth Hardening**: `SameSite=None; Secure` cookies in production + `sessionStorage` Bearer fallback (`POST /api/auth/login`), scrypt password hashing, duplicate report hints (`≤1.5 km`, `≤24h`), and rule-based triage chips.
- **Official NCRB ETL & Hybrid Ensemble Learning**: 4,408 merged district-year rows (2017–2022, 36 states/UTs) + 2001–2014 IPC panel (10,186 rows), **Expanding-Window Temporal CV**, 36 lazy-loaded district GeoJSON drill-down files, printable/PDF district briefings (`@media print`), and downloadable `2023` actuals drift template CSV.

---

## Live Screenshots

| Night Watch (Dark Theme) | Safe Route Planner & Dark OSM Basemap |
|---|---|
| ![Night Watch Overview](docs/screenshots/home-dark.png) | ![Safe Route Planner](docs/screenshots/heatmap-route.png) |

| NCRB District ML & Forecasts (Dark) | Tamil (`ta`) Localization | Mobile (`390×844`) |
|---|---|---|
| ![NCRB District ML](docs/screenshots/ncrb-dark.png) | ![Tamil Localization](docs/screenshots/home-tamil.png) | ![Mobile Home](docs/screenshots/home-mobile.png) |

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

### 2023 NCRB Actuals Drift Scoring
- Included archives in `DataSets/` cover `2001–2014` and `2017–2022` (`0` fabricated 2023 actuals are shipped).
- Use the admin validation form with verified district records matching the same 25 category definitions. A state total or a different year cannot validate these district forecasts.
- To score true out-of-sample drift once you extract official 2023 rows from NCRB PDFs or state police portals:
  1. Download the schema template from `/ncrb` (**Template CSV**) or `GET /api/ncrb/actuals-template`.
  2. Run `python backend/ingest_ncrb_actuals.py path/to/ncrb_2023_actuals.csv`. Keep the frozen evaluation files separate from any training experiments.
  3. GitHub Actions workflow `.github/workflows/ncrb-drift-check.yml` automates drift reporting.

---

## Local Development Setup

### Prerequisites
- Python 3.10+
- Node.js 20+ and npm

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

### GitHub Pages

Open [CrimeSafe on GitHub Pages](https://digarsingh.github.io/Crime-Prediction/). Pushes to `main` that change the frontend trigger the [Pages workflow](https://github.com/DigarSingh/Crime-Prediction/actions/workflows/pages.yml). It runs the frontend tests and publishes only `frontend/dist-pages/`. Run `npm run build:pages` from `frontend/` to reproduce the static build. Each React route has a directory entry point for direct links and reloads.

The Pages site uses the existing Render API for public data and routing. Admin sign-in and authenticated AI features open on [Vercel](https://crime-prediction-india.vercel.app/). Keep secrets out of `.env.pages` because Vite bundles public variables into browser code.

### Docker and hosted services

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

### Permanent Database, Neon Setup & Custom Domain Checklist
- **Neon Cloud Services:** Link and deploy via `neon deploy --env .env`. Schema migrations live in `backend/migrations/001_init_neon.sql` and `002_v33_features.sql` (idempotent, RLS off for Realtime). On Render set pooled `DATABASE_URL` + direct `DATABASE_URL_UNPOOLED`; on Vercel set public `VITE_NEON_FUNCTION_URL=/neon-api`, `VITE_NEON_AUTH_URL=/neon-auth`, and `VITE_NEON_REALTIME_URL`.
- **Custom Domain (4-step checklist):**
  1. Attach your domain in **Vercel → Project → Settings → Domains** (add DNS CNAME/A records).
  2. Append `https://yourdomain.com` to **`CORS_ORIGINS`** in Render (`crimesafe-backend` → Environment).
  3. Run `neon neon-auth domain add https://yourdomain.com` and add `https://yourdomain.com` to `EXTRA_ALLOWED_ORIGINS` on `safetyapi` (plus `preview.realtime.allowedOrigins` in `neon.ts` and redeploy).
  4. Verify `https://yourdomain.com/neon-api/health` and `/api/health` CORS headers.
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
| `GET` | `/api/admin/overview`, `/api/admin/audit-logs`, `/api/admin/digests` | Admin | Reports, SOS, uploads, audit logs, and safety digests |
| `POST` | `/api/admin/digests/run` | Admin | Generate & persist a live aggregated safety snapshot on demand |
| `PATCH` | `/api/admin/reports/<id>`, `/api/admin/sos/<id>` | Admin | Report moderation & SOS lifecycle status |
| `POST` | `/upload` / `/api/upload` | Admin | Validated CSV ingestion (UTF-8, 10 MB cap, safe path) |
| `GET` | `/api/ncrb/actuals-template` | Public | Downloadable 2023 actuals CSV template for drift scoring |
| `GET` | `/neon-api/health`, `/neon-api/stations?q=`, `/neon-api/reports`, `/neon-api/digests` | Public (Neon Edge) | Neon Postgres 18 health, GIN FTS search, public reports, weekly digests |
| `POST` | `/neon-api/reports/live`, `/neon-api/stats/live` | Public (Neon Edge) | Seals deterministic read-only queries for Neon Realtime |
| `GET/POST/DELETE` | `/neon-api/watchlist` | Neon Auth JWT | Cross-device citizen saved districts/cities |
| `GET` / `POST` | `/neon-api/ai/status`, `/ai/brief`, `/ai/triage` | Public / JWT | Neon AI Gateway status & contextual EN/HI briefs (requires prepaid credits) |
| `POST` | `/neon-api/cron/weekly-digest` | Neon Trigger | Scheduled Monday `03:00 UTC` digest writer (`parseTriggerDelivery`) |

---

## Ethics & Privacy Charter

**Prediction does not equal accusation.** Risk estimates are probabilistic summaries of historical incident density for situational safety planning. No citizen PII is stored for risk queries, and no live police dispatch CAD webhook is attached — call **112** for active physical emergencies.
