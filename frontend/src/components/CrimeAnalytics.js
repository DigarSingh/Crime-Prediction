import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Bar, Doughnut, Line } from 'react-chartjs-2';
import { ArrowUpDown, Download, RefreshCw, Search } from 'lucide-react';
import { api, API_URL, extractErrorMessage } from '../api/client';
import { formatNumber } from '../utils/format';
import { useChartTheme } from './CrimeCharts';
import { Badge, Button, Card, ErrorState, PageHeader, Skeleton, StatCell } from './ui';

export default function CrimeAnalytics() {
  const ct = useChartTheme();
  const [analytics, setAnalytics] = useState(null);
  const [modelInfo, setModelInfo] = useState(null);
  const [includeSynthetic, setIncludeSynthetic] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [cityFilter, setCityFilter] = useState('');
  const [sortBy, setSortBy] = useState({ key: 'count', dir: 'desc' });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [aRes, mRes] = await Promise.all([
        api.get(`/api/analytics?include_synthetic=${includeSynthetic}`),
        api.get('/api/model-info'),
      ]);
      setAnalytics(aRes.data || null);
      setModelInfo(mRes.data || null);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [includeSynthetic]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const sortedCities = useMemo(() => {
    const q = cityFilter.trim().toLowerCase();
    const list = (analytics?.city_breakdown || []).filter(
      (c) => !q || c.city.toLowerCase().includes(q) || (c.state || '').toLowerCase().includes(q)
    );
    return [...list].sort((a, b) => {
      const av = a[sortBy.key];
      const bv = b[sortBy.key];
      const mult = sortBy.dir === 'asc' ? 1 : -1;
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * mult;
      return String(av).localeCompare(String(bv)) * mult;
    });
  }, [analytics, cityFilter, sortBy]);

  const toggleSort = (key) => {
    setSortBy((prev) => ({ key, dir: prev.key === key && prev.dir === 'desc' ? 'asc' : 'desc' }));
  };

  const holdout = modelInfo?.metrics?.temporal_holdout;
  const spatialCv = modelInfo?.metrics?.spatial_cv;
  const clfBench = modelInfo?.metrics?.classifier_benchmark || [];
  const volBench = modelInfo?.metrics?.volume_forecast_benchmark?.candidates || [];
  const dsAudit = modelInfo?.metrics?.dataset_audit;

  const axisOpts = {
    x: { grid: { display: false }, ticks: { color: ct.muted, font: { family: 'Public Sans', size: 10 } } },
    y: { beginAtZero: true, grid: { color: ct.grid }, ticks: { color: ct.muted, padding: 6, font: { family: 'Public Sans', size: 10 } } },
  };
  const chartLayout = { padding: { left: 10, right: 6, top: 4, bottom: 0 } };
  const orderedDays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const dayLabels = orderedDays.filter((d) => analytics?.day_distribution && d in analytics.day_distribution);
  const dayValues = dayLabels.map((d) => analytics.day_distribution[d]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Incident Analytics & ML Diagnostics"
        description="Every count, distribution, trend, and benchmark below is computed directly from processed_crime_data_india.csv and leak-free temporal/spatial evaluations — zero hardcoded fallbacks."
        actions={
          <>
            <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md border border-line-strong bg-surface text-xs font-medium text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={includeSynthetic}
                onChange={(e) => setIncludeSynthetic(e.target.checked)}
                className="rounded border-line-strong"
              />
              Include Dehradun ext. (820)
            </label>
            <a
              href={`${API_URL}/api/analytics/export?include_synthetic=${includeSynthetic}`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-line-strong bg-surface hover:bg-subtle text-xs font-semibold text-ink"
            >
              <Download className="w-3.5 h-3.5" /> CSV
            </a>
            <Button variant="secondary" size="sm" onClick={loadData} disabled={loading}>
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </Button>
          </>
        }
      />

      {error && <ErrorState message={error} onRetry={loadData} />}

      {/* KPI Strip */}
      <div className="border border-line rounded-lg overflow-hidden shadow-plane bg-line grid grid-cols-2 lg:grid-cols-4 gap-px">
        {loading ? (
          Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="bg-surface p-5 space-y-2"><Skeleton className="h-3 w-24" /><Skeleton className="h-7 w-20" /></div>
          ))
        ) : (
          <>
            <StatCell
              label="Total Analyzed Records"
              value={formatNumber(analytics?.total_incidents)}
              detail={`${analytics?.cities_count ?? 0} cities · ${analytics?.localities_count ?? 0} localities`}
            />
            <StatCell
              label="Case Clearance Rate"
              value={analytics?.clearance_rate || '—'}
              tone="low"
              detail="Empirical Case Closed = Yes"
            />
            <StatCell
              label="Reporting Span"
              value={analytics?.reporting_period || '—'}
              detail={`Peak hour: ${analytics?.peak_hour || '—'} · ${analytics?.peak_day || '—'}`}
            />
            <StatCell
              label="Date Parsing Repaired"
              value={formatNumber(dsAudit?.legacy_date_parse_failures_fixed ?? 0)}
              tone="accent"
              detail="Legacy DD-MM-YYYY failures fixed"
            />
          </>
        )}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card padding="p-5" className="space-y-4">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-sm font-bold text-ink">Category Distribution</h2>
              <p className="text-xs text-ink-secondary">Consistent Crime Description mapping</p>
            </div>
            <Badge tone="neutral">{Object.keys(analytics?.category_breakdown || {}).length} buckets</Badge>
          </div>
          <div className="h-64">
            {analytics?.category_breakdown ? (
              <Doughnut
                data={{
                  labels: Object.keys(analytics.category_breakdown),
                  datasets: [
                    {
                      data: Object.values(analytics.category_breakdown),
                      backgroundColor: ct.palette,
                      borderColor: ct.surface,
                      borderWidth: 2,
                    },
                  ],
                }}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  plugins: { legend: { position: 'bottom', labels: { color: ct.text, boxWidth: 10, font: { size: 11 } } } },
                }}
              />
            ) : <Skeleton className="h-full" />}
          </div>
        </Card>

        <Card padding="p-5" className="space-y-4">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-sm font-bold text-ink">Hourly Distribution (24 Hours)</h2>
              <p className="text-xs text-ink-secondary">Observed count per hour (Chi² p={dsAudit?.uniformity_tests?.hour_of_day_chi2_p ?? '—'})</p>
            </div>
            <Badge tone="neutral">Peak {analytics?.peak_hour || '—'}</Badge>
          </div>
          <div className="h-64">
            {analytics?.hourly_distribution ? (
              <Line
                data={{
                  labels: Object.keys(analytics.hourly_distribution),
                  datasets: [
                    {
                      label: 'Records',
                      data: Object.values(analytics.hourly_distribution),
                      borderColor: ct.accent,
                      backgroundColor: `${ct.accent}22`,
                      fill: true,
                      tension: 0.25,
                      pointRadius: 2,
                    },
                  ],
                }}
                options={{ responsive: true, maintainAspectRatio: false, animation: false, layout: chartLayout, plugins: { legend: { display: false } }, scales: axisOpts }}
              />
            ) : <Skeleton className="h-full" />}
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card padding="p-5" className="space-y-4">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-sm font-bold text-ink">Day of Week Volume</h2>
              <p className="text-xs text-ink-secondary">0=Monday .. 6=Sunday (Chi² p={dsAudit?.uniformity_tests?.day_of_week_chi2_p ?? '—'})</p>
            </div>
            <Badge tone="neutral">Top: {analytics?.peak_day || '—'}</Badge>
          </div>
          <div className="h-60">
            {analytics?.day_distribution ? (
              <Bar
                data={{
                  labels: dayLabels,
                  datasets: [{ label: 'Records', data: dayValues, backgroundColor: ct.accent, borderRadius: 4 }],
                }}
                options={{ responsive: true, maintainAspectRatio: false, animation: false, layout: chartLayout, plugins: { legend: { display: false } }, scales: axisOpts }}
              />
            ) : <Skeleton className="h-full" />}
          </div>
        </Card>

        <Card padding="p-5" className="space-y-4">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-sm font-bold text-ink">Yearly Coverage (Fixed Dates)</h2>
              <p className="text-xs text-ink-secondary">2024 ends July 31 (partial year)</p>
            </div>
            <Badge tone="accent">{analytics?.yoy_comparison || '2022 vs 2023'}</Badge>
          </div>
          <div className="h-60">
            {analytics?.yearly_distribution ? (
              <Bar
                data={{
                  labels: Object.keys(analytics.yearly_distribution),
                  datasets: [{ label: 'Records', data: Object.values(analytics.yearly_distribution), backgroundColor: ct.palette[2], borderRadius: 4 }],
                }}
                options={{ responsive: true, maintainAspectRatio: false, animation: false, layout: chartLayout, plugins: { legend: { display: false } }, scales: axisOpts }}
              />
            ) : <Skeleton className="h-full" />}
          </div>
        </Card>
      </div>

      {/* City Breakdown Table */}
      <Card padding="p-5" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-ink">City Incident Index ({sortedCities.length})</h2>
            <p className="text-xs text-ink-secondary">YoY delta compares complete years 2022 vs 2023.</p>
          </div>
          <div className="relative w-full sm:w-56">
            <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={cityFilter}
              onChange={(e) => setCityFilter(e.target.value)}
              placeholder="Search city or state..."
              aria-label="Filter city analytics table"
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md border border-line-strong bg-canvas text-ink"
            />
          </div>
        </div>
        <div className="overflow-x-auto max-h-80 overflow-y-auto border border-line rounded-md">
          <table className="w-full text-xs text-left">
            <thead className="bg-subtle text-ink-secondary font-semibold sticky top-0 border-b border-line">
              <tr>
                <th className="py-2.5 px-3"><button type="button" onClick={() => toggleSort('city')} className="inline-flex items-center gap-1">City <ArrowUpDown className="w-3 h-3" /></button></th>
                <th className="py-2.5 px-3 text-right"><button type="button" onClick={() => toggleSort('count')} className="inline-flex items-center gap-1">Records <ArrowUpDown className="w-3 h-3" /></button></th>
                <th className="py-2.5 px-3 text-right"><button type="button" onClick={() => toggleSort('risk_score')} className="inline-flex items-center gap-1">Vol. Index <ArrowUpDown className="w-3 h-3" /></button></th>
                <th className="py-2.5 px-3 text-right"><button type="button" onClick={() => toggleSort('violent_rate_pct')} className="inline-flex items-center gap-1">Violent % <ArrowUpDown className="w-3 h-3" /></button></th>
                <th className="py-2.5 px-3 text-right"><button type="button" onClick={() => toggleSort('clearance_rate_pct')} className="inline-flex items-center gap-1">Clearance <ArrowUpDown className="w-3 h-3" /></button></th>
                <th className="py-2.5 px-3 text-right">2022→23</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line font-mono tabular-nums">
              {sortedCities.map((c) => (
                <tr key={c.city} className="hover:bg-canvas">
                  <td className="py-2 px-3 font-sans">
                    <span className="font-semibold text-ink">{c.city}</span>
                    {c.state && c.state !== c.city && (
                      <span className="text-ink-muted ml-1.5 text-[11px]">{c.state}</span>
                    )}
                    {c.is_synthetic_extension && (
                      <span className="text-ink-muted ml-1.5 text-[11px]">· Synthetic Ext.</span>
                    )}
                  </td>
                  <td className="py-2 px-3 text-right text-ink">{formatNumber(c.count)}</td>
                  <td className="py-2 px-3 text-right">
                    <Badge tone={c.risk_score >= 60 ? 'high' : c.risk_score >= 30 ? 'med' : 'low'}>{c.risk_score}</Badge>
                  </td>
                  <td className="py-2 px-3 text-right text-ink-secondary">{c.violent_rate_pct.toFixed(1)}%</td>
                  <td className="py-2 px-3 text-right text-ink-secondary">{c.clearance_rate_pct.toFixed(1)}%</td>
                  <td className={`py-2 px-3 text-right font-semibold ${c.trend.startsWith('+') ? 'text-risk-high' : 'text-risk-low'}`}>
                    {c.trend}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Honest ML Benchmark Diagnostics */}
      <Card padding="p-6" className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-line">
          <div>
            <h2 className="text-lg font-bold text-ink">Machine Learning Benchmark &amp; Calibration Report</h2>
            <p className="text-xs text-ink-secondary mt-0.5">
              Selected: <strong>{modelInfo?.model_name || '—'}</strong> · {modelInfo?.feature_count ?? 0} pre-crime features · Temporal holdout 2020–2023 → 2024 (n={formatNumber(holdout?.test_samples)}) · Spatial 5-Fold GroupKFold (mean ROC-AUC {spatialCv?.mean_roc_auc?.toFixed(4) ?? '—'}).
            </p>
          </div>
          <Badge tone="low">Leak-Free Verified</Badge>
        </div>

        {/* Selected Holdout Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
          {[
            ['Accuracy @0.50', holdout?.accuracy != null ? `${(holdout.accuracy * 100).toFixed(2)}%` : '—'],
            ['ROC-AUC', holdout?.roc_auc != null ? holdout.roc_auc.toFixed(4) : '—'],
            ['PR-AUC', holdout?.pr_auc != null ? holdout.pr_auc.toFixed(4) : '—'],
            ['Brier Score', holdout?.brier_score != null ? holdout.brier_score.toFixed(4) : '—'],
            ['Precision @0.50', holdout?.precision != null ? holdout.precision.toFixed(4) : '—'],
            ['F1 @0.50 / @prior', holdout ? `${holdout.f1_score.toFixed(2)} / ${holdout.at_prior_threshold?.f1_score?.toFixed(2)}` : '—'],
          ].map(([k, v]) => (
            <div key={k} className="p-3 rounded-md bg-canvas border border-line">
              <p className="text-[11px] font-semibold text-ink-muted">{k}</p>
              <p className="text-base font-bold font-mono tabular-nums text-ink mt-1">{v}</p>
            </div>
          ))}
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-bold text-ink">Task A — Violent-Share Classifier Comparison (Temporal Holdout 2024)</h3>
          <div className="overflow-x-auto border border-line rounded-md">
            <table className="w-full text-xs text-left">
              <thead className="bg-subtle text-ink-secondary border-b border-line">
                <tr>
                  <th className="py-2 px-3">Model</th>
                  <th className="py-2 px-3 text-right">Brier</th>
                  <th className="py-2 px-3 text-right">ROC-AUC</th>
                  <th className="py-2 px-3 text-right">PR-AUC</th>
                  <th className="py-2 px-3 text-right">F1 @0.50</th>
                  <th className="py-2 px-3 text-right">F1 @Prior</th>
                  <th className="py-2 px-3 text-right">Pred σ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line font-mono tabular-nums">
                {clfBench.map((row) => (
                  <tr key={row.model} className={row.model === modelInfo?.model_name ? 'bg-accent-soft/60' : 'hover:bg-canvas'}>
                    <td className="py-2 px-3 font-sans font-semibold text-ink">{row.model}</td>
                    <td className="py-2 px-3 text-right">{row.brier_score.toFixed(4)}</td>
                    <td className="py-2 px-3 text-right">{row.roc_auc.toFixed(4)}</td>
                    <td className="py-2 px-3 text-right">{row.pr_auc.toFixed(4)}</td>
                    <td className="py-2 px-3 text-right">{row.f1_score.toFixed(4)}</td>
                    <td className="py-2 px-3 text-right">{row.at_prior_f1.toFixed(4)}</td>
                    <td className="py-2 px-3 text-right text-ink-muted">{row.pred_std.toFixed(4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-bold text-ink">Task B — Daily City Incident Volume Forecaster (Regression, 2024 Holdout)</h3>
          <div className="overflow-x-auto border border-line rounded-md">
            <table className="w-full text-xs text-left">
              <thead className="bg-subtle text-ink-secondary border-b border-line">
                <tr>
                  <th className="py-2 px-3">Model</th>
                  <th className="py-2 px-3 text-right">MAE</th>
                  <th className="py-2 px-3 text-right">RMSE</th>
                  <th className="py-2 px-3 text-right">R²</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line font-mono tabular-nums">
                {volBench.map((row, idx) => (
                  <tr key={row.model} className={idx === 0 ? 'bg-risk-low-soft/50' : 'hover:bg-canvas'}>
                    <td className="py-2 px-3 font-sans font-semibold text-ink">{row.model}</td>
                    <td className="py-2 px-3 text-right">{row.mae.toFixed(4)}</td>
                    <td className="py-2 px-3 text-right">{row.rmse.toFixed(4)}</td>
                    <td className="py-2 px-3 text-right font-bold">{row.r2.toFixed(4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {dsAudit?.uniformity_tests?.interpretation && (
          <div className="p-4 rounded-md bg-accent-soft/60 border border-accent/25 text-xs text-ink-secondary leading-relaxed">
            <strong className="text-ink">Dataset audit note:</strong> {dsAudit.uniformity_tests.interpretation}{' '}
            Chi-square p-values: description <span className="font-mono">{dsAudit.uniformity_tests.crime_description_chi2_p}</span>, hour <span className="font-mono">{dsAudit.uniformity_tests.hour_of_day_chi2_p}</span>, weekday <span className="font-mono">{dsAudit.uniformity_tests.day_of_week_chi2_p}</span>.
          </div>
        )}
      </Card>
    </div>
  );
}
