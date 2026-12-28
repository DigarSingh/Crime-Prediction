# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Two primary audiences served equally:
1. **Citizens in Indian cities** checking localized neighborhood risk, viewing high-density crime zones, filing anonymous safety incident reports, and locating verified police stations / emergency helplines (112, 100, 1091, 1930, 108) during urgent situations.
2. **Public-safety analysts and administrators** inspecting historical incident distributions, evaluating leak-free machine learning model metrics and calibration honestly, monitoring data-pipeline health, reviewing crowdsourced reports/SOS logs, managing datasets, and exporting reports.

## Product Purpose

CrimeSafe AI is a transparent, privacy-first public-safety intelligence and emergency response web application. It combines multi-scale BallTree geospatial analysis (500m, 1km, 3km, 5km), leak-free calibrated ML risk estimation, dynamic geofencing, verified emergency precinct lookup, and real dataset-backed analytics—without fabricating accuracy claims or hiding uncertainty.

## Positioning

Unlike opaque predictive-policing tools or demos that report leaked 99% accuracy on post-crime fields, CrimeSafe AI enforces strict pre-crime feature governance, publishes honest temporal holdout and spatial cross-validation metrics alongside baseline comparisons, refuses to extrapolate outside indexed municipal coverage, and clearly labels synthetic benchmark extensions.

## Operating Context

- Desktop, tablet, and mobile browsers (citizens often check safety or emergency numbers on phones; analysts use desktop tables, maps, and charts).
- Local development and containerized production deployment using Flask 3.1 + SQLAlchemy (SQLite local, PostgreSQL-ready) and React 18 + Tailwind CSS + Leaflet + Chart.js.
- Optional third-party APIs (OpenWeather, NewsAPI, Google Maps/Mapbox, Eventbrite/Ticketmaster, Firebase) must degrade gracefully when unconfigured; free/local fallbacks (Nominatim reverse geocoding, offline spatial index, local geodesic safe-route scoring) operate without paid API keys.

## Capabilities and Constraints

- Seven primary workflows: Operations Overview (`/`), Localized Risk Prediction (`/predict`), Interactive Hotspot & Geofence Map (`/heatmap`), Emergency Response & SOS (`/emergency`), Incident Analytics & Model Diagnostics (`/analytics`), Authenticated Admin Console (`/admin`), and Methodology, Ethics & Governance (`/about`).
- Additional high-value capabilities: persistent incident reporting & SOS logs, prediction history with CSV/JSON export, live search/filtering across stations/cities/reports, explainable factor breakdown + uncertainty/confidence indicators, safe-route risk comparison using real hotspot geometry, light/dark theme toggle persisted locally, and accessible keyboard navigation.
- Strict ethics & privacy: no citizen PII collected or stored for risk lookups; prediction ≠ accusation; all synthetic dataset extensions explicitly tagged and disclosed.
- Strict security: no client-side hardcoded secrets, server-verified admin authentication with hashed credentials and HttpOnly cookie/Bearer session tokens, strict coordinate and upload validation, parameterized SQLAlchemy queries, rate limiting, security headers, and restricted CORS.
- Dataset preserved: `backend/crime_dataset_india.csv` (40,160 rows, 29 cities) plus clearly flagged synthetic Dehradun extension (820 rows) after fixing the `MM-DD-YYYY` date parsing bug and category sampling bias.

## Brand Commitments

- Name: **CrimeSafe AI** (Public Safety Intelligence & Emergency Response Platform).
- Core principle: **Prediction ≠ Accusation** (transparent, responsible public-safety intelligence).
- Emergency hotline anchor: **112** (India National Emergency Number), alongside 100, 1091, 1930, 108.

## Evidence on Hand

- `backend/crime_dataset_india.csv`: 40,160 rows, 14 columns, 29 Indian cities, spanning `2020-01-01 00:00` to `2024-07-31 07:00` (1 record/hour synthetic benchmark; non-uniform city volume from Delhi 5,400 to Rajkot 320; uniform crime descriptions ~1,859–1,980 each).
- Verified police station directory inside backend (17 precincts covering Delhi, Mumbai, Bangalore, and Dehradun with landline and CUG contact fields).
- Real OpenWeather and NewsAPI keys present in local `backend/.env` (unprinted/gitignored); Google Maps, Mapbox, Eventbrite, Ticketmaster, and Firebase credentials are absent.
- Absent evidence (must NOT be fabricated): real street-level FIR GPS coordinates, real police dispatch webhook connectivity, real citizen testimonials, or claims of high violent-crime predictive accuracy when the underlying data lacks signal.

## Product Principles

1. **Radical statistical honesty:** Never fabricate accuracy, trends, or confidence. Show actual evaluated metrics, baselines, and uncertainty—including `Insufficient Data` when out of coverage.
2. **Safety-first clarity under stress:** Emergency helplines, SOS beacon, and nearest verified precincts must be reachable in one click and readable under glare or fatigue.
3. **Privacy and non-accusation by design:** Treat predictions as situational awareness over historical density, never as judgments of people or neighborhoods.
4. **Local-first resilience:** Core prediction, spatial queries, mapping, route scoring, analytics, and persistence work cleanly offline/without paid APIs.
5. **Dual-audience precision:** Citizens get fast, plain-language guidance; analysts get inspectable metrics, filters, exports, and audit trails.

## Accessibility & Inclusion

- Target WCAG 2.1 AA contrast in both light and dark themes.
- Full keyboard navigation, visible focus states, semantic landmarks, ARIA labels on interactive controls/maps/charts, `prefers-reduced-motion` support, and clear non-color-only risk indicators (text + icon + pattern/contrast).
