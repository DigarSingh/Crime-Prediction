---
name: CrimeSafe AI
description: Civic Gazette Operations Atlas — transparent public-safety intelligence, geospatial risk estimation, and emergency response UI with Daylight and Night Watch themes.
colors:
  rail-pine: "#11222b"
  rail-hover: "#19313d"
  canvas-limestone: "#f3f5f4"
  surface-white: "#ffffff"
  subtle-mist: "#e9eeec"
  ink-primary: "#122027"
  ink-secondary: "#3f525c"
  ink-muted: "#5b6f7a"
  border-hairline: "#d5dde0"
  border-strong: "#aebbc1"
  accent-marine: "#175c76"
  accent-marine-hover: "#11475c"
  accent-soft: "#e3f0f4"
  risk-high: "#be3422"
  risk-high-soft: "#fbeae7"
  risk-medium: "#9c5f0c"
  risk-medium-soft: "#fcf3e3"
  risk-low: "#186954"
  risk-low-soft: "#e4f3ee"
  night-canvas: "#0c1318"
  night-surface: "#121c24"
  night-rail: "#090f14"
  night-ink: "#e8eef2"
  night-accent: "#4aa3c4"
typography:
  headline:
    fontFamily: "Public Sans, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Public Sans, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "1rem"
    fontWeight: 700
    lineHeight: 1.35
  body:
    fontFamily: "Public Sans, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontFamily: "Public Sans, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.25
  mono:
    fontFamily: "JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, monospace"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.4
rounded:
  sm: "6px"
  md: "8px"
  pill: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.accent-marine}"
    textColor: "{colors.surface-white}"
    rounded: "{rounded.sm}"
    padding: "8px 16px"
  button-primary-hover:
    backgroundColor: "{colors.accent-marine-hover}"
  button-danger:
    backgroundColor: "{colors.risk-high}"
    textColor: "{colors.surface-white}"
    rounded: "{rounded.sm}"
    padding: "8px 16px"
  button-secondary:
    backgroundColor: "{colors.surface-white}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.sm}"
    padding: "8px 16px"
  card-plane:
    backgroundColor: "{colors.surface-white}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.md}"
    padding: "20px"
  badge-pill:
    rounded: "{rounded.pill}"
    padding: "2px 10px"
---

# Design System: CrimeSafe AI

## Overview

**Creative North Star: "Civic Gazette Operations Atlas"**

CrimeSafe AI is designed as a crisp, authoritative public-safety operations sheet built for dual audiences: citizens seeking calm, legible guidance and emergency contacts under stress, and analysts inspecting real historical incident datasets and leak-free ML benchmarks. It deliberately refuses dark-neon cyber-dashboard clichés, glowing edges, purple gradient cards, and emoji icons.

A fixed deep pine-slate navigation rail anchors the shell across seven focused workflows, pairing a daylight limestone-paper canvas with ruled white work planes — and a matching low-glare **Night Watch** dark theme toggled from the rail or mobile top bar.

**Key Characteristics:**
- Fixed 240px desktop navigation rail (`#11222b`) with persistent `Emergency 112` anchor and live API status dot.
- Restrained semantic color palette where vermilion (`#be3422`), ochre (`#9c5f0c`), and pine-green (`#186954`) carry state and risk meaning exclusively.
- Tabular numeric alignment (`tabular-nums lining-nums`) and `JetBrains Mono` reserved strictly for coordinates, counts, codes, and telephone numbers.
- Single-stroke Lucide icons (`strokeWidth 1.75`) replacing Unicode emojis across every navigation item, control, and status notice.

## Colors

Semantic state drives color allocation; decorative gradients are omitted.

### Primary
- **Marine Teal** (`#175c76` light / `#4aa3c4` dark): Primary actions, active navigation item, links, map target pin, and focus rings.
- **Deep Pine Rail** (`#11222b` light / `#090f14` dark): Persistent navigation shell anchoring orientation across light and dark polarities.

### Semantic State
- **Vermilion Risk** (`#be3422` light / `#f06a56` dark): Reserved exclusively for High Risk indicators, active SOS alerts, and `Emergency 112` actions.
- **Ochre Moderate** (`#9c5f0c` light / `#e6a844` dark): Medium Risk zones, pending review states, and low-coverage warnings.
- **Pine Verified** (`#186954` light / `#44ba99` dark): Low Risk zones, healthy API status, verified reports, and recommended safe corridors.

### Neutral
- **Limestone Canvas** (`#f3f5f4` light / `#0c1318` dark): Application ground separating flat white planes cleanly without heavy drop shadows.
- **Surface Plane** (`#ffffff` light / `#121c24` dark): Primary container surface for tables, maps, forms, and charts.
- **Ink Primary / Secondary / Muted** (`#122027` / `#3f525c` / `#5b6f7a` light; `#e8eef2` / `#b1c0ca` / `#8ea0ac` dark): All body and secondary text tuned to ≥ 4.5:1 WCAG AA contrast.

**The Semantic Ink Rule.** High-saturation vermilion, ochre, and pine tones appear only where they communicate genuine risk level, operational health, or emergency dispatch priority — never as decorative card stripes.

## Typography

**UI & Heading Font:** `Public Sans` (fallback: system sans)
**Data & Coordinate Font:** `JetBrains Mono` (fallback: monospace)

**Character:** `Public Sans` provides crisp civic legibility across dense tables, forms, and emergency directories; `JetBrains Mono` keeps coordinates, hotline numbers, and statistical benchmarks aligned in rigid columns.

### Hierarchy
- **Headline** (`700`, `1.5rem`, `line-height: 1.25`, `-0.02em`): Single page title inside `PageHeader` — no kicker/eyebrow labels above headings.
- **Title** (`700`, `1rem`, `line-height: 1.35`): Section headings inside cards and dialogs.
- **Body** (`400`, `0.875rem`, `line-height: 1.55`): Prose constrained to `65–75ch`.
- **Label** (`600`, `0.75rem`, `line-height: 1.25`): Form labels, table headers, badges, and metric captions.
- **Mono Figures** (`JetBrains Mono`, `tabular-nums lining-nums`): Coordinates, KPI numbers, probabilities, p-values, and phone numbers.

## Layout

- **App Shell:** Fixed `240px` (`lg:w-60`) left navigation rail on desktop (`>=1024px`); sticky `56px` mobile header with accessible slide-over drawer (`<1024px`).
- **Content Max Width:** `1360px` centered inside the main column with responsive padding (`16px` mobile, `24px` tablet, `32px` desktop).
- **Spacing Rhythm:** Consistent `24px` (`gap-6` / `space-y-6`) vertical cadence between major sections, `16px–20px` inside cards, hairline `1px` cell gaps (`gap-px bg-line`) for ruled KPI strips.
- **Breakpoints:** Tailwind defaults (`sm: 640px`, `md: 768px`, `lg: 1024px`, `xl: 1280px`).

## Elevation & Depth

Surfaces sit flat at rest and rely on crisp `1px` hairline borders (`#d5dde0` light / `#243440` dark) and subtle tonal separation between canvas and surface planes.

### Shadow Vocabulary
- **Plane** (`0 1px 2px rgba(17, 34, 43, 0.05)`): Subtle resting lift on cards and ruled strips.
- **Raised** (`0 6px 18px rgba(17, 34, 43, 0.08), 0 1px 3px rgba(17, 34, 43, 0.05)`): Floating dropdowns, Leaflet popups, mobile drawer, and toast notifications only.

## Shapes

- **Cards & Containers:** `8px` radius (`rounded-lg`) with uniform `1px` borders — never one-sided accent stripes (`border-l-4`).
- **Buttons & Inputs:** `6px` radius (`rounded-md`) for crisp, standard web-control affordances.
- **Badges & Status Pills:** Full pill (`9999px`) with soft tinted ground and subtle matching border.

## Components

### Buttons
- **Shape:** `6px` radius, `font-semibold`, `focus-visible` 2px marine-teal outline with 2px offset.
- **Primary / Danger / Secondary / Ghost:** Marine-teal fill for primary workflows (`Run Risk Check`), vermilion fill exclusively for SOS/112, bordered white surface for secondary controls, transparent hover tint for inline actions.

### Ruled Stat Strip
- Contiguous grid separated by `1px` borders (`gap-px bg-line`), displaying concise label, tabular figure, and factual provenance subtitle.

### RiskMeter
- Horizontal bar displaying point estimate, muted translucent uncertainty interval band (`[lower–upper%]`), and accessible `role="progressbar"` attributes alongside explicit threshold labels (`0% Low`, `35% Moderate`, `65% High`).

### Geodesic Multi-Scale Radius Matrix
- Compact 4-row telemetry table (`500m`, `1km`, `3km`, `5km`) showing BallTree counts, violent subset, density/km², coverage pill, and nearest-incident distance synced directly to concentric Leaflet circles.

### Navigation
- Persistent pine-slate rail with `aria-current="page"`, live API indicator dot, theme polarity switch (`Light` / `Dark`), and `Emergency 112` button.

## Do's and Don'ts

### Do:
- **Do** use `tabular-nums` and `JetBrains Mono` for coordinates, counts, metrics, and hotline digits.
- **Do** show real uncertainty intervals, baseline comparisons, and `Insufficient Data` states honestly.
- **Do** maintain WCAG 2.1 AA contrast (`≥ 4.5:1`) in both Daylight and Night Watch themes.
- **Do** honor `prefers-reduced-motion` and provide keyboard focus outlines and skip-to-content navigation.

### Don't:
- **Don't** add kicker/eyebrow labels above headings or gradient text.
- **Don't** use one-sided colored border bars (`border-l-4`) on rounded boxes or nest cards unnecessarily.
- **Don't** substitute Unicode emojis for Lucide single-stroke icons.
- **Don't** hardcode fake metrics, credentials, or fallback percentages in client code.
