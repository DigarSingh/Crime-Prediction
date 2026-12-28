---
version: 1
slug: "frontend-src-app-js"
primary_target: "frontend/src/App.js"
related_targets: ["frontend/src/components/Dashboard.js","frontend/src/components/PredictionForm.js","frontend/src/components/CrimeHeatmap.js","frontend/src/components/EmergencyResponse.js","frontend/src/components/CrimeAnalytics.js","frontend/src/components/AdminPanel.js","frontend/src/components/About.js"]
---

# Surface Brief: CrimeSafe AI Application Shell & Operations Overview

## Scope & Mode
- Primary route: `/` (with shared shell across `/predict`, `/heatmap`, `/emergency`, `/analytics`, `/admin`, `/about`).
- Visitor mode: **Operate** (dual-audience public-safety tool for citizens and analysts; code-led build).
- Audience & jobs: Citizens checking localized neighborhood risk and emergency contacts; analysts inspecting real historical distributions, model diagnostics, community reports, and dataset health.

## Direction contract
THESIS: CrimeSafe AI is rendered as a Civic Gazette Operations Atlas — a crisp, authoritative daylight planning sheet that refuses dark-neon cyber-dashboard clichés and purple gradient card grids, leading with real geographic coverage, transparent uncertainty, and immediate 112 emergency access.
OWN-WORLD: Fixed deep pine-slate navigation rail (`#11222b`) paired with limestone-paper ground (`#f3f5f4`) and white ruled work planes (`#ffffff`), with a matching low-glare Night Watch dark theme (`#0d1419` ground, `#131d24` surface). Semantic ink is strictly reserved for state: deep marine-teal (`#175c76`) primary actions, vermilion (`#be3422`) High Risk and 112 SOS, ochre (`#a9660e`) Moderate Risk, pine-green (`#186954`) Low Risk and healthy services. Typography pairs `Public Sans` for UI/prose with `JetBrains Mono` strictly for coordinates, codes, and tabular numerals; Lucide single-stroke icons replace emojis.
STORY: Users land on live verified database/dataset metrics, understand what data exists and how honest the model is, jump directly into `/predict` or `/emergency` (`112`), inspect incidents on the map, review crowdsourced reports, or authenticate into `/admin`.
FIRST VIEWPORT: Fixed 248px left rail (brand mark, 7 nav routes, live API status dot, theme switch, persistent 112 SOS link) plus top utility header and clean operations grid: heading with primary `Run Risk Check` and `Emergency 112` actions, four compact ruled metric cells (`40,980` indexed records, active geofences, verified clearance rate, live model status with explicit ROC-AUC disclosure), split interactive hotspot map preview alongside real category bar chart, and a compact operational feed showing community reports and honest benchmark summary.
FORM: Civil Defense / Gazette Reference Atlas — Daylight Operations Sheet; list position 7; `seed:ef7b1af649c1379d`. Raises from declined challengers: fixed-column tabular alignment and instant row state tinting (`signals-instruments-split-flap-concourse`), restrained single-focal-panel discipline (`brand-identity-canon-saville-catalog-sleeve`), magnitude-scaled map marker hierarchy and low-glare night mode (`notation-diagram-systems-star-atlas`), crisp transfer links between Prediction, Map, and Emergency (`wayfinding-cartography-signage-midnight-transit-diagram`).
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.
