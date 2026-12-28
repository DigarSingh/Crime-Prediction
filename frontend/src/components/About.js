import React from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ShieldAlert, XCircle } from 'lucide-react';
import { Card, PageHeader } from './ui';
import NeonServicesCard from './NeonServicesCard';
import { useLanguage } from '../context/LanguageContext';

export default function About() {
  const { t } = useLanguage();
  return (
    <article className="max-w-4xl space-y-6">
      <PageHeader
        title={t.aboutTitle}
        description={t.aboutDesc}
      />

      <Card padding="p-6" className="space-y-3">
        <h2 className="text-lg font-bold text-ink">Responsible AI Charter</h2>
        <p className="text-sm text-ink-secondary leading-relaxed max-w-[70ch]">
          <strong className="text-ink">Prediction does not equal accusation.</strong> Risk estimates reflect historical incident concentrations and spatial proximity only. They exist for situational awareness, travel planning, and emergency preparedness — never to profile individuals, neighborhoods, or communities. Anonymous risk lookups store no personal identity.
        </p>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card padding="p-5" className="space-y-3">
          <h2 className="text-sm font-bold text-risk-low inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" /> Approved Pre-Crime Features (21)
          </h2>
          <ul className="text-xs text-ink-secondary space-y-1.5 list-disc list-inside leading-relaxed">
            <li>Coordinates (<code className="font-mono">Latitude</code>, <code className="font-mono">Longitude</code>)</li>
            <li>BallTree incident counts &amp; densities across 500m, 1km, 3km, and 5km (computed strictly inside each CV fold)</li>
            <li>Cyclical sin/cos encodings for hour, weekday (<code className="font-mono">0=Mon</code>), and month</li>
            <li>Weekend and late-night window flags</li>
          </ul>
        </Card>

        <Card padding="p-5" className="space-y-3">
          <h2 className="text-sm font-bold text-risk-high inline-flex items-center gap-2">
            <XCircle className="w-4 h-4" /> Strictly Excluded Leakage Fields
          </h2>
          <ul className="text-xs text-ink-secondary space-y-1.5 list-disc list-inside leading-relaxed">
            <li><code className="font-mono">Police Deployed</code> &amp; <code className="font-mono">Case Closed</code> / <code className="font-mono">Date Case Closed</code></li>
            <li><code className="font-mono">Weapon Used</code>, <code className="font-mono">Victim Age</code>, <code className="font-mono">Victim Gender</code></li>
            <li><code className="font-mono">Crime Description</code>, <code className="font-mono">Crime Domain</code>, <code className="font-mono">Crime Code</code></li>
            <li>Synthetic Dehradun extension rows excluded from validation metrics</li>
          </ul>
        </Card>
      </div>

      <Card padding="p-6" className="space-y-3">
        <h2 className="text-lg font-bold text-ink inline-flex items-center gap-2">
          <ShieldAlert className="w-5 h-5 text-risk-med" /> Dataset Audit &amp; Known Limitations
        </h2>
        <div className="text-sm text-ink-secondary space-y-2.5 leading-relaxed max-w-[70ch]">
          <p>
            The base dataset (<code className="font-mono text-xs">crime_dataset_india.csv</code>, 40,160 rows, 29 cities) is a synthetic benchmark spanning <strong>2020-01-01 to 2024-07-31</strong> with one record per hour. Chi-square tests confirm uniform distributions across crime descriptions (p = 0.93), hour of day (p = 0.35), and day of week (p = 1.00).
          </p>
          <p>
            During the rebuild, we fixed a legacy date-parsing defect where <code className="font-mono text-xs">%d-%m-%Y</code> silently coerced <strong>24,320 rows (60.6%)</strong> to 2022-01-01, and replaced the biased 9-category Dehradun extension with an unbiased 820-row sample flagged <code className="font-mono text-xs">is_synthetic_extension=1</code>.
          </p>
          <p>
            Spatial coordinates are synthetically dispersed (σ ≈ 550 m) around verified Indian municipal locality centroids because the source CSV records city names only. All station contacts are seeded from public police directories, and no live police CAD dispatch webhook is connected — dialing <strong>112</strong> is required for active physical dispatch.
          </p>
        </div>
      </Card>

      <Card padding="p-6" className="space-y-3">
        <h2 className="text-lg font-bold text-ink">Architecture Summary</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-ink-secondary">
          <div className="p-3.5 rounded-md bg-canvas border border-line">
            <p className="font-bold text-ink mb-1">Frontend</p>
            <p>React 18, React Router v7, Tailwind CSS token themes (Light / Night Watch), Leaflet + OpenStreetMap basemaps, Chart.js 4, Lucide icons.</p>
          </div>
          <div className="p-3.5 rounded-md bg-canvas border border-line">
            <p className="font-bold text-ink mb-1">Backend API</p>
            <p>Flask 3.1 Blueprints, SQLAlchemy 2.0 (SQLite local / PostgreSQL-ready), scrypt session auth, sliding-window rate limiting, deterministic geodesic routing.</p>
          </div>
          <div className="p-3.5 rounded-md bg-canvas border border-line">
            <p className="font-bold text-ink mb-1">ML Pipeline</p>
            <p>Scikit-Learn + XGBoost benchmark suite, CalibratedClassifierCV, leak-free BallTree splits, dual-task violent-share + daily city volume evaluation.</p>
          </div>
        </div>
      </Card>

      <NeonServicesCard />

      <div className="flex flex-wrap gap-4 text-xs font-semibold text-accent">
        <Link to="/" className="hover:underline">Operations Overview</Link>
        <Link to="/predict" className="hover:underline">Risk Prediction</Link>
        <Link to="/analytics" className="hover:underline">ML Benchmarks</Link>
        <Link to="/emergency" className="hover:underline">Emergency 112</Link>
      </div>
    </article>
  );
}
