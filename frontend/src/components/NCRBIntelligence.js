import React, { useCallback, useEffect, useState } from 'react';
import { Bar, Line } from 'react-chartjs-2';
import RegisteredCases from './RegisteredCases';
import {
  Activity,
  ArrowUpDown,
  Bookmark,
  CheckCircle2,
  Cpu,
  Download,
  Gauge,
  GitCompare,
  Landmark,
  Layers,
  Map as MapIcon,
  Printer,
  RefreshCw,
  Search,
  Sliders,
  Sparkles,
  X,
} from 'lucide-react';
import { api, API_URL, extractErrorMessage } from '../api/client';
import { useLanguage } from '../context/LanguageContext';
import { addWatchlistItem, getNeonAuthClient, isNeonAuthEnabled, requestNeonAiBrief } from '../lib/neon';
import { formatNumber } from '../utils/format';
import { useChartTheme } from './CrimeCharts';
import IndiaChoroplethMap from './IndiaChoroplethMap';
import { Badge, Button, Card, ErrorState, PageHeader, Skeleton, StatCell } from './ui';

const KIND_LABELS = {
  individual: 'Individual',
  ensemble_equal: 'Equal Vote',
  ensemble_weighted: 'Weighted SLSQP',
  ensemble_stacking: 'Stacking',
  ensemble_blending: 'Blending',
  baseline: 'Baseline',
};

function WeightBars({ weights, colorClass = 'bg-accent' }) {
  const entries = Object.entries(weights || {})
    .filter(([, w]) => w > 0.001)
    .sort((a, b) => b[1] - a[1]);
  if (entries.length === 0) return <p className="text-xs text-ink-muted">No active weights.</p>;
  return (
    <div className="space-y-2">
      {entries.map(([name, w]) => {
        const pct = (w * 100).toFixed(1);
        return (
          <div key={name} className="flex items-center gap-3 text-xs">
            <span className="w-28 truncate font-medium text-ink">{name}</span>
            <div className="flex-1 h-2 rounded-full bg-subtle overflow-hidden">
              <div className={`h-full rounded-full ${colorClass}`} style={{ width: `${Math.max(2, w * 100)}%` }} />
            </div>
            <span className="w-12 text-right font-mono tabular-nums text-ink-secondary">{pct}%</span>
          </div>
        );
      })}
    </div>
  );
}

function DiversityTable({ title, subtitle, models, matrix, mode }) {
  if (!models?.length || !matrix?.length) return null;
  const short = (m) => (m.length > 7 ? m.slice(0, 6) : m);
  return (
    <div className="space-y-2">
      <div>
        <h4 className="text-xs font-bold text-ink">{title}</h4>
        <p className="text-[11px] text-ink-muted">{subtitle}</p>
      </div>
      <div className="overflow-x-auto border border-line rounded-md">
        <table className="w-full text-[11px] font-mono tabular-nums text-center">
          <thead className="bg-subtle text-ink-secondary border-b border-line">
            <tr>
              <th className="py-1.5 px-2 text-left font-sans">Model</th>
              {models.map((m) => (
                <th key={m} className="py-1.5 px-2" title={m}>{short(m)}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {models.map((rowName, i) => (
              <tr key={rowName}>
                <td className="py-1.5 px-2 text-left font-sans font-semibold text-ink whitespace-nowrap">{rowName}</td>
                {matrix[i].map((val, j) => {
                  const diag = i === j;
                  let cellBg = '';
                  if (!diag) {
                    if (mode === 'corr') {
                      cellBg = val < 0.88 ? 'bg-risk-low-soft/70 text-ink font-semibold' : val < 0.95 ? 'bg-accent-soft/50 text-ink' : 'text-ink-muted';
                    } else {
                      cellBg = val >= 0.06 ? 'bg-risk-low-soft/70 text-ink font-semibold' : val >= 0.03 ? 'bg-accent-soft/50 text-ink' : 'text-ink-muted';
                    }
                  } else {
                    cellBg = 'bg-canvas text-ink-muted';
                  }
                  return (
                    <td key={`${i}-${j}`} className={`py-1.5 px-2 ${cellBg}`}>
                      {mode === 'corr' ? val.toFixed(2) : `${(val * 100).toFixed(1)}%`}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function NCRBIntelligence() {
  const ct = useChartTheme();
  const { t, lang } = useLanguage();
  const [districtActionMsg, setDistrictActionMsg] = useState('');
  const [districtAiBrief, setDistrictAiBrief] = useState('');
  const [districtAiBusy, setDistrictAiBusy] = useState(false);
  const [overview, setOverview] = useState(null);
  const [metrics, setMetrics] = useState(null);
  const [ensembleReport, setEnsembleReport] = useState(null);
  const [driftState, setDriftState] = useState(null);
  const [states, setStates] = useState([]);
  const [districts, setDistricts] = useState([]);
  const [historical, setHistorical] = useState(null);
  const [selectedDetail, setSelectedDetail] = useState(null);
  const [compareItems, setCompareItems] = useState([]);

  // Live Ensemble What-If Simulator state
  const [shockPct, setShockPct] = useState(0);
  const [simResult, setSimResult] = useState(null);
  const [simLoading, setSimLoading] = useState(false);
  const [simError, setSimError] = useState(null);

  const [stateFilter, setStateFilter] = useState('ALL');
  const [tierFilter, setTierFilter] = useState('ALL');
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState('forecast_2023_total');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ovRes, mRes, stRes, hRes, ensRes, drRes] = await Promise.all([
        api.get('/api/ncrb/overview'),
        api.get('/api/ncrb/metrics'),
        api.get('/api/ncrb/states'),
        api.get('/api/ncrb/historical'),
        api.get('/api/ncrb/ensemble-report').catch(() => null),
        api.get('/api/ncrb/drift-report').catch(() => null),
      ]);
      setOverview(ovRes.data);
      setMetrics(mRes.data?.metrics || null);
      setStates(stRes.data?.states || []);
      setHistorical(hRes.data || null);
      setEnsembleReport(ensRes?.data?.report || null);
      setDriftState(drRes?.data || null);
      const top = ovRes.data?.top_districts?.[0];
      if (top) {
        api
          .get(`/api/ncrb/district/${top.state_code}/${top.district_code}`)
          .then((d) => setSelectedDetail(d.data))
          .catch(() => {});
      }
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadDistricts = useCallback(async () => {
    try {
      const params = new URLSearchParams({ sort_by: sortBy, limit: '100' });
      if (stateFilter !== 'ALL') params.set('state', stateFilter);
      if (tierFilter !== 'ALL') params.set('tier', tierFilter);
      if (query.trim()) params.set('q', query.trim());
      const res = await api.get(`/api/ncrb/districts?${params.toString()}`);
      setDistricts(res.data?.districts || []);
    } catch {
      // handled gracefully
    }
  }, [stateFilter, tierFilter, query, sortBy]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    loadDistricts();
  }, [loadDistricts]);

  const inspectDistrict = async (d) => {
    try {
      const res = await api.get(`/api/ncrb/district/${d.state_code}/${d.district_code}`);
      setSelectedDetail(res.data);
      setSimResult(null);
      setShockPct(0);
      setSimError(null);
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  const toggleCompareDistrict = async (d, e) => {
    e.stopPropagation();
    const key = `${d.state_code}-${d.district_code}`;
    if (compareItems.some((c) => `${c.forecast.state_code}-${c.forecast.district_code}` === key)) {
      setCompareItems((prev) => prev.filter((c) => `${c.forecast.state_code}-${c.forecast.district_code}` !== key));
      return;
    }
    if (compareItems.length >= 3) return;
    try {
      const res = await api.get(`/api/ncrb/district/${d.state_code}/${d.district_code}`);
      setCompareItems((prev) => [...prev.slice(0, 2), res.data]);
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  const runLiveSimulation = async (overrideShock) => {
    const f = selectedDetail?.forecast;
    if (!f) return;
    const effectiveShock = overrideShock !== undefined ? overrideShock : shockPct;
    setSimLoading(true);
    setSimError(null);
    try {
      const res = await api.post('/api/ncrb/predict', {
        state_code: f.state_code,
        district_code: f.district_code,
        growth_shock_pct: effectiveShock,
      });
      setSimResult(res.data?.prediction || null);
    } catch (err) {
      setSimError(extractErrorMessage(err));
    } finally {
      setSimLoading(false);
    }
  };

  const chartLayout = { padding: { left: 10, right: 6, top: 4, bottom: 0 } };
  const axisOpts = {
    x: { grid: { display: false }, ticks: { color: ct.muted, font: { family: 'Public Sans', size: 10 } } },
    y: { beginAtZero: true, grid: { color: ct.grid }, ticks: { color: ct.muted, padding: 6, font: { family: 'Public Sans', size: 10 } } },
  };

  const summary = overview?.summary;
  const regEns = ensembleReport?.regression_ensemble;
  const clfEns = ensembleReport?.classification_ensemble;
  const binEns = ensembleReport?.binary_ensemble || metrics?.binary_high_risk_detector;
  const histVal = ensembleReport?.historical_2001_2014_validation || metrics?.historical_2001_2014_validation;

  const exportUrl = `${API_URL}/api/ncrb/export?state=${encodeURIComponent(stateFilter)}&tier=${encodeURIComponent(tierFilter)}&q=${encodeURIComponent(query)}`;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.ncrbTitle}
        description={t.ncrbDesc}
        actions={
          <>
            <a
              href={exportUrl}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-line-strong bg-surface hover:bg-subtle text-xs font-semibold text-ink"
            >
              <Download className="w-3.5 h-3.5" /> {t.exportCsv}
            </a>
            <Button variant="secondary" size="sm" onClick={loadOverview} disabled={loading}>
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> {t.refresh}
            </Button>
          </>
        }
      />

      {error && <ErrorState message={error} onRetry={loadOverview} />}

      {/* KPI Strip */}
      <div className="border border-line rounded-lg overflow-hidden shadow-plane bg-line grid grid-cols-2 lg:grid-cols-4 gap-px">
        {loading ? (
          Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="bg-surface p-5 space-y-2"><Skeleton className="h-3 w-24" /><Skeleton className="h-7 w-20" /></div>
          ))
        ) : (
          <>
            <StatCell
              label={t.ncrbKpiR2}
              value={overview?.model_summary?.r2_log != null ? overview.model_summary.r2_log.toFixed(4) : '—'}
              tone="low"
              detail={`${regEns?.selected_architecture || overview?.model_summary?.volume_model || 'Hybrid'} · raw R² ${overview?.model_summary?.r2_raw?.toFixed(2) ?? '—'}`}
            />
            <StatCell
              label={t.ncrbKpiTierAcc}
              value={overview?.model_summary?.tier_accuracy != null ? `${(overview.model_summary.tier_accuracy * 100).toFixed(2)}%` : '—'}
              tone="accent"
              detail={`AUC ${overview?.model_summary?.tier_roc_auc?.toFixed(4) ?? '—'} · ECE ${clfEns?.selected_test_metrics?.ece?.toFixed(4) ?? '—'}`}
            />
            <StatCell
              label={t.ncrbKpiAuc}
              value={overview?.model_summary?.binary_roc_auc != null ? overview.model_summary.binary_roc_auc.toFixed(4) : '—'}
              tone="med"
              detail={`Acc ${((overview?.model_summary?.binary_accuracy ?? 0) * 100).toFixed(1)}% · Brier ${binEns?.brier?.toFixed(4) ?? '—'}`}
            />
            <StatCell
              label={t.ncrbKpiCoverage}
              value={`${summary?.districts_count ?? 0} dist.`}
              detail={`${summary?.states_count ?? 0} states/UTs · ${formatNumber(summary?.forecast_2023)} est. 2023`}
            />
          </>
        )}
      </div>

      <RegisteredCases />
      {/* National Trend & Top Categories */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card padding="p-5" className="space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-ink">{t.ncrbTrendTitle}</h2>
              <p className="text-xs text-ink-secondary">{t.ncrbTrendDesc}</p>
            </div>
            {summary?.yoy_2022_2023_pct != null ? (
              <Badge tone="low" className="whitespace-nowrap shrink-0">
                2023: {summary.yoy_2022_2023_pct >= 0 ? '+' : ''}{summary.yoy_2022_2023_pct}%
              </Badge>
            ) : (
              <Skeleton className="h-5 w-20 shrink-0" />
            )}
          </div>
          <div className="h-64">
            {overview?.yearly_series ? (
              <Line
                data={{
                  labels: overview.yearly_series.map((y) => (y.is_forecast ? `${y.year} (Est.)` : String(y.year))),
                  datasets: [
                    {
                      label: 'Total Cases',
                      data: overview.yearly_series.map((y) => y.total),
                      borderColor: ct.accent,
                      backgroundColor: `${ct.accent}22`,
                      fill: true,
                      tension: 0.25,
                      pointRadius: 4,
                    },
                    {
                      label: 'Women & Child',
                      data: overview.yearly_series.map((y) => y.women_child),
                      borderColor: ct.palette[0],
                      tension: 0.25,
                      pointRadius: 3,
                    },
                    {
                      label: 'Cyber & Financial',
                      data: overview.yearly_series.map((y) => y.cyber_financial),
                      borderColor: ct.palette[2],
                      tension: 0.25,
                      pointRadius: 3,
                    },
                  ],
                }}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  animation: false,
                  layout: chartLayout,
                  plugins: { legend: { position: 'bottom', labels: { color: ct.text, boxWidth: 10, font: { size: 11 } } } },
                  scales: axisOpts,
                }}
              />
            ) : <Skeleton className="h-full" />}
          </div>
        </Card>

        <Card padding="p-5" className="space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-ink">{t.ncrbTopHeadsTitle}</h2>
              <p className="text-xs text-ink-secondary">{t.ncrbTopHeadsDesc}</p>
            </div>
            <Badge tone="neutral">Archive 2</Badge>
          </div>
          <div className="h-64">
            {overview?.top_categories_2022 ? (
              <Bar
                data={{
                  labels: Object.keys(overview.top_categories_2022).slice(0, 7).map((s) => s.length > 18 ? `${s.slice(0, 17)}…` : s),
                  datasets: [{ label: '2022 Cases', data: Object.values(overview.top_categories_2022).slice(0, 7), backgroundColor: ct.accent, borderRadius: 4 }],
                }}
                options={{ responsive: true, maintainAspectRatio: false, animation: false, layout: chartLayout, plugins: { legend: { display: false } }, scales: axisOpts }}
              />
            ) : <Skeleton className="h-full" />}
          </div>
        </Card>
      </div>

      {/* Interactive India 36-State Choropleth Risk Map */}
      <Card padding="p-5" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-start gap-2">
            <MapIcon className="w-4 h-4 text-accent mt-0.5 shrink-0" />
            <div>
              <h2 className="text-sm font-bold text-ink">{t.choroplethTitle}</h2>
              <p className="text-xs text-ink-secondary">Compare all 36 states/UTs by total projected volume, high-risk district share, or YoY change.</p>
            </div>
          </div>
          {stateFilter !== 'ALL' && (
            <Button variant="secondary" size="sm" onClick={() => setStateFilter('ALL')}>
              Clear Filter ({stateFilter})
            </Button>
          )}
        </div>
        <IndiaChoroplethMap
          states={states}
          districts={districts}
          selectedState={stateFilter}
          onSelectState={(st) => setStateFilter(st)}
          onSelectDistrict={(d) => inspectDistrict(d)}
        />
      </Card>

      {/* Out-of-Sample Forecast Drift Monitor (2023 Actuals) */}
      {driftState && (
        <Card padding="p-4" className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="space-y-0.5">
            <strong className="text-ink">{t.ncrbDriftLabel}</strong>{' '}
            {driftState.status === 'AWAITING_ACTUALS' ? (
              <span className="text-ink-secondary">
                Awaiting matched 2023 district data for the same crime categories. Upload via <code className="font-mono text-[11px]">POST /api/admin/ncrb/ingest-actuals</code> or <code className="font-mono text-[11px]">backend/ingest_ncrb_actuals.py</code> to score live drift vs stored 2023 forecasts.
              </span>
            ) : (
              <span className="text-ink-secondary font-mono">
                {driftState.report?.actuals_year} matched {driftState.report?.matched_districts} dist. · R²(log)={driftState.report?.metrics?.r2_log} · PI90={(driftState.report?.metrics?.pi90_actual_coverage * 100).toFixed(1)}% · TierAcc={(driftState.report?.metrics?.tier_accuracy * 100).toFixed(1)}%
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={`${API_URL}/api/ncrb/actuals-template`}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-line-strong bg-surface hover:bg-subtle text-ink font-semibold whitespace-nowrap"
            >
              <Download className="w-3 h-3" /> {t.templateCsv}
            </a>
            <Badge tone={driftState.status === 'OK' ? 'low' : driftState.status === 'DRIFT_WARNING' ? 'med' : driftState.status === 'RETRAIN_RECOMMENDED' ? 'high' : 'neutral'} className="shrink-0 whitespace-nowrap">
              {driftState.status}
            </Badge>
          </div>
        </Card>
      )}

      {/* District Explorer + Selected District Dossier */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <Card padding="p-5" className="xl:col-span-8 space-y-4">
          <div>
            <h2 className="text-base font-bold text-ink">{t.explorerTitle}</h2>
            <p className="text-xs text-ink-secondary">Click any row to inspect 2017–2022 trajectory, conformal 90% interval, confidence entropy, and run live what-if ensemble inference below.</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <div className="relative sm:col-span-2">
              <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t.searchDistrictPlaceholder}
                aria-label="Search NCRB districts"
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md border border-line-strong bg-canvas text-ink"
              />
            </div>
            <select
              value={stateFilter}
              onChange={(e) => setStateFilter(e.target.value)}
              aria-label="Filter by state"
              className="px-2.5 py-1.5 text-xs rounded-md border border-line-strong bg-canvas text-ink"
            >
              <option value="ALL">{t.allStates} ({states.length})</option>
              {states.map((st) => <option key={st.state_name} value={st.state_name}>{st.state_name}</option>)}
            </select>
            <select
              value={tierFilter}
              onChange={(e) => setTierFilter(e.target.value)}
              aria-label="Filter by risk tier"
              className="px-2.5 py-1.5 text-xs rounded-md border border-line-strong bg-canvas text-ink"
            >
              <option value="ALL">{t.allRiskTiers}</option>
              <option value="High">High Risk</option>
              <option value="Medium">Medium Risk</option>
              <option value="Low">Low Risk</option>
            </select>
          </div>

          <div className="overflow-x-auto max-h-96 overflow-y-auto border border-line rounded-md">
            <table className="w-full text-xs text-left">
              <thead className="bg-subtle text-ink-secondary font-semibold sticky top-0 border-b border-line">
                <tr>
                  <th className="py-2.5 px-3"><button type="button" onClick={() => setSortBy('district_name')} className="inline-flex items-center gap-1">District <ArrowUpDown className="w-3 h-3" /></button></th>
                  <th className="py-2.5 px-3 text-right"><button type="button" onClick={() => setSortBy('actual_2022_total')} className="inline-flex items-center gap-1">2022 <ArrowUpDown className="w-3 h-3" /></button></th>
                  <th className="py-2.5 px-3 text-right"><button type="button" onClick={() => setSortBy('forecast_2023_total')} className="inline-flex items-center gap-1">2023 Est. <ArrowUpDown className="w-3 h-3" /></button></th>
                  <th className="py-2.5 px-3 text-right">90% PI</th>
                  <th className="py-2.5 px-3 text-right">Conf.</th>
                  <th className="py-2.5 px-3 text-right">Risk Tier</th>
                  <th className="py-2.5 px-2 text-center">Cmp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line font-mono tabular-nums">
                {districts.map((d) => {
                  const key = `${d.state_code}-${d.district_code}`;
                  const active = selectedDetail?.forecast?.state_code === d.state_code && selectedDetail?.forecast?.district_code === d.district_code;
                  const inCompare = compareItems.some((c) => `${c.forecast.state_code}-${c.forecast.district_code}` === key);
                  return (
                    <tr
                      key={key}
                      onClick={() => inspectDistrict(d)}
                      className={`cursor-pointer ${active ? 'bg-accent-soft' : 'hover:bg-canvas'}`}
                    >
                      <td className="py-2 px-3 font-sans">
                        <span className="font-semibold text-ink">{d.district_name}</span>
                        {d.state_name !== d.district_name && <span className="text-ink-muted ml-1.5 text-[11px]">{d.state_name}</span>}
                      </td>
                      <td className="py-2 px-3 text-right text-ink-secondary">{formatNumber(d.actual_2022_total)}</td>
                      <td className="py-2 px-3 text-right font-semibold text-ink">{formatNumber(d.forecast_2023_total)}</td>
                      <td className="py-2 px-3 text-right text-ink-muted text-[11px] whitespace-nowrap">
                        {formatNumber(d.forecast_2023_low_90)}–{formatNumber(d.forecast_2023_high_90)}
                      </td>
                      <td className="py-2 px-3 text-right font-sans text-[11px] text-ink-secondary">
                        {d.confidence_label || '—'}
                      </td>
                      <td className="py-2 px-3 text-right">
                        <Badge tone={d.predicted_risk_tier === 'High' ? 'high' : d.predicted_risk_tier === 'Medium' ? 'med' : 'low'}>
                          {d.predicted_risk_tier}
                        </Badge>
                      </td>
                      <td className="py-2 px-2 text-center">
                        <button
                          type="button"
                          onClick={(e) => toggleCompareDistrict(d, e)}
                          disabled={!inCompare && compareItems.length >= 3}
                          aria-label={inCompare ? `Remove ${d.district_name} from comparison` : `Compare ${d.district_name}`}
                          className={`px-2 py-0.5 rounded border text-[10px] font-sans font-semibold transition-colors ${
                            inCompare
                              ? 'bg-[#175c76] text-white border-[#175c76]'
                              : 'bg-surface text-ink-secondary border-line-strong hover:bg-subtle disabled:opacity-40'
                          }`}
                        >
                          {inCompare ? 'Added' : '+'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>

        <Card padding="p-5" className="xl:col-span-4 space-y-4 h-fit">
          <div className="flex items-center gap-2 text-sm font-bold text-ink">
            <Landmark className="w-4 h-4 text-accent" />
            <span>{selectedDetail ? `${selectedDetail.forecast.district_name} Dossier` : 'Select a district'}</span>
          </div>
          {selectedDetail ? (
            <>
              <div className="text-xs text-ink-secondary space-y-1">
                <p>{selectedDetail.forecast.state_name}</p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Badge tone={selectedDetail.forecast.predicted_risk_tier === 'High' ? 'high' : selectedDetail.forecast.predicted_risk_tier === 'Medium' ? 'med' : 'low'}>
                    {selectedDetail.forecast.predicted_risk_tier} Risk
                  </Badge>
                  {selectedDetail.forecast.confidence_label && (
                    <Badge tone={selectedDetail.forecast.confidence_label === 'High' ? 'low' : selectedDetail.forecast.confidence_label === 'Moderate' ? 'accent' : 'med'}>
                      {selectedDetail.forecast.confidence_label} Conf.
                    </Badge>
                  )}
                  <span className="font-mono text-[11px]">
                    Top-25% P: {(selectedDetail.forecast.high_risk_top25_prob * 100).toFixed(1)}%
                  </span>
                </div>
              </div>
              <div className="h-44">
                <Bar
                  data={{
                    labels: [...selectedDetail.history_2017_2022.map((h) => String(h.year)), '2023*'],
                    datasets: [
                      {
                        label: 'Cases',
                        data: [...selectedDetail.history_2017_2022.map((h) => h.total), selectedDetail.forecast.forecast_2023_total],
                        backgroundColor: [...selectedDetail.history_2017_2022.map(() => ct.accent), ct.palette[2]],
                        borderRadius: 4,
                      },
                    ],
                  }}
                  options={{ responsive: true, maintainAspectRatio: false, animation: false, layout: chartLayout, plugins: { legend: { display: false } }, scales: axisOpts }}
                />
              </div>
              <div className="space-y-1.5 text-xs border-t border-line pt-3">
                <p className="font-bold text-ink">Top 2022 Official Categories</p>
                {Object.entries(selectedDetail.categories_2022 || {}).slice(0, 6).map(([cat, cnt]) => (
                  <div key={cat} className="flex justify-between gap-2">
                    <span className="text-ink-secondary truncate">{cat}</span>
                    <span className="font-mono tabular-nums text-ink">{formatNumber(cnt)}</span>
                  </div>
                ))}
              </div>
              {selectedDetail.ipc_history_2001_2014?.length > 0 && (
                <div className="text-[11px] text-ink-muted pt-2 border-t border-line font-mono">
                  Archive IPC 2001–2014 matched ({selectedDetail.ipc_history_2001_2014.length} yrs)
                </div>
              )}

              <div className="pt-3 border-t border-line space-y-2 no-print">
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => window.print()}
                  >
                    <Printer className="w-3.5 h-3.5" /> {t.printPdf}
                  </Button>
                  {isNeonAuthEnabled && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={async () => {
                        setDistrictActionMsg('');
                        try {
                          const auth = getNeonAuthClient();
                          const tokRes = await auth?.token?.();
                          const tok = tokRes?.data?.token;
                          if (!tok) {
                            setDistrictActionMsg('Sign in under Methodology → Neon Auth to save districts.');
                            return;
                          }
                          await addWatchlistItem(
                            {
                              label: `${selectedDetail.forecast.district_name}, ${selectedDetail.forecast.state_name}`,
                              city: selectedDetail.forecast.district_name,
                              state: selectedDetail.forecast.state_name,
                              state_code: selectedDetail.forecast.state_code,
                              district_code: selectedDetail.forecast.district_code,
                            },
                            tok
                          );
                          setDistrictActionMsg('Saved to your cross-device Watchlist.');
                        } catch (err) {
                          setDistrictActionMsg(err?.message || 'Unable to save district.');
                        }
                      }}
                    >
                      <Bookmark className="w-3.5 h-3.5" /> {t.watchBtn}
                    </Button>
                  )}
                  {import.meta.env.MODE === 'pages' ? (
                    <a href="https://crime-prediction-india.vercel.app/ncrb" className="text-xs text-accent underline">
                      {t.aiBriefBtn} ↗
                    </a>
                  ) : <Button
                    variant="secondary"
                    size="sm"
                    disabled={districtAiBusy}
                    onClick={async () => {
                      setDistrictAiBusy(true);
                      setDistrictAiBrief('');
                      setDistrictActionMsg('');
                      try {
                        const auth = getNeonAuthClient();
                        const tokRes = await auth?.token?.();
                        const tok = tokRes?.data?.token;
                        if (!tok) {
                          setDistrictActionMsg('Sign in under Methodology → Neon Auth to generate an AI brief.');
                          return;
                        }
                        const fc = selectedDetail.forecast;
                        const res = await requestNeonAiBrief({
                          city: `${fc.district_name}, ${fc.state_name}`,
                          focus: 'district risk awareness and preparedness',
                          lang,
                          riskTier: fc.predicted_risk_tier,
                          forecastTotal: fc.forecast_2023_total,
                          low90: fc.forecast_2023_low_90,
                          high90: fc.forecast_2023_high_90,
                          token: tok,
                        });
                        if (res.ok) {
                          setDistrictAiBrief(res.data?.brief || '');
                        } else {
                          setDistrictActionMsg(res.data?.error || 'AI Gateway unavailable.');
                        }
                      } catch (err) {
                        setDistrictActionMsg(err?.message || 'AI request failed.');
                      } finally {
                        setDistrictAiBusy(false);
                      }
                    }}
                  >
                    <Sparkles className="w-3.5 h-3.5" /> {districtAiBusy ? '…' : t.aiBriefBtn}
                  </Button>}
                </div>
                {districtActionMsg && (
                  <p className="text-[11px] text-ink-secondary">{districtActionMsg}</p>
                )}
                {districtAiBrief && (
                  <p className="text-[11px] text-ink-secondary p-2.5 rounded bg-canvas border border-line whitespace-pre-wrap leading-relaxed">
                    {districtAiBrief}
                  </p>
                )}
              </div>
            </>
          ) : (
            <Skeleton className="h-56" />
          )}
        </Card>
      </div>

      {/* Side-by-Side District Comparison (up to 3 districts) */}
      {compareItems.length > 0 && (
        <Card padding="p-6" className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-line">
            <div className="flex items-center gap-2">
              <GitCompare className="w-4 h-4 text-accent" />
              <h2 className="text-base font-bold text-ink">{t.ncrbCompareTitle} ({compareItems.length}/3)</h2>
            </div>
            <Button variant="secondary" size="sm" onClick={() => setCompareItems([])}>
              Clear All
            </Button>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-6 h-60">
              <Line
                data={{
                  labels: ['2017', '2018', '2019', '2020', '2021', '2022', '2023*'],
                  datasets: compareItems.map((item, idx) => {
                    const colors = ['#175c76', '#be3422', '#186954'];
                    const yrMap = {};
                    (item.history_2017_2022 || []).forEach((h) => { yrMap[String(h.year)] = h.total; });
                    yrMap['2023*'] = item.forecast.forecast_2023_total;
                    return {
                      label: item.forecast.district_name,
                      data: ['2017', '2018', '2019', '2020', '2021', '2022', '2023*'].map((y) => yrMap[y] ?? null),
                      borderColor: colors[idx % colors.length],
                      backgroundColor: colors[idx % colors.length],
                      tension: 0.25,
                      pointRadius: 3,
                    };
                  }),
                }}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  animation: false,
                  layout: chartLayout,
                  plugins: { legend: { position: 'bottom', labels: { color: ct.text, boxWidth: 10, font: { size: 11 } } } },
                  scales: axisOpts,
                }}
              />
            </div>
            <div className="lg:col-span-6 overflow-x-auto border border-line rounded-md">
              <table className="w-full text-xs text-left">
                <thead className="bg-subtle text-ink-secondary border-b border-line">
                  <tr>
                    <th className="py-2 px-3">Metric</th>
                    {compareItems.map((c) => (
                      <th key={`${c.forecast.state_code}-${c.forecast.district_code}`} className="py-2 px-2.5 text-right">
                        <span className="inline-flex items-center gap-1">
                          {c.forecast.district_name}
                          <button
                            type="button"
                            aria-label={`Remove ${c.forecast.district_name}`}
                            onClick={() =>
                              setCompareItems((prev) =>
                                prev.filter((x) => `${x.forecast.state_code}-${x.forecast.district_code}` !== `${c.forecast.state_code}-${c.forecast.district_code}`)
                              )
                            }
                            className="text-ink-muted hover:text-risk-high"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line font-mono tabular-nums">
                  <tr><td className="py-1.5 px-3 font-sans text-ink-secondary">2022 Actual</td>{compareItems.map((c, i) => <td key={i} className="py-1.5 px-2.5 text-right">{formatNumber(c.forecast.actual_2022_total)}</td>)}</tr>
                  <tr><td className="py-1.5 px-3 font-sans text-ink-secondary">2023 Forecast</td>{compareItems.map((c, i) => <td key={i} className="py-1.5 px-2.5 text-right font-bold text-ink">{formatNumber(c.forecast.forecast_2023_total)}</td>)}</tr>
                  <tr><td className="py-1.5 px-3 font-sans text-ink-secondary">YoY Change</td>{compareItems.map((c, i) => <td key={i} className="py-1.5 px-2.5 text-right">{c.forecast.yoy_change_pct >= 0 ? '+' : ''}{c.forecast.yoy_change_pct}%</td>)}</tr>
                  <tr><td className="py-1.5 px-3 font-sans text-ink-secondary">90% Conformal PI</td>{compareItems.map((c, i) => <td key={i} className="py-1.5 px-2.5 text-right text-[11px]">{formatNumber(c.forecast.forecast_2023_low_90)}–{formatNumber(c.forecast.forecast_2023_high_90)}</td>)}</tr>
                  <tr><td className="py-1.5 px-3 font-sans text-ink-secondary">Risk Tier</td>{compareItems.map((c, i) => <td key={i} className="py-1.5 px-2.5 text-right"><Badge tone={c.forecast.predicted_risk_tier === 'High' ? 'high' : c.forecast.predicted_risk_tier === 'Medium' ? 'med' : 'low'}>{c.forecast.predicted_risk_tier}</Badge></td>)}</tr>
                  <tr><td className="py-1.5 px-3 font-sans text-ink-secondary">Top-25% Prob</td>{compareItems.map((c, i) => <td key={i} className="py-1.5 px-2.5 text-right">{(c.forecast.high_risk_top25_prob * 100).toFixed(1)}%</td>)}</tr>
                  <tr><td className="py-1.5 px-3 font-sans text-ink-secondary">Entropy / Conf.</td>{compareItems.map((c, i) => <td key={i} className="py-1.5 px-2.5 text-right">{c.forecast.prediction_entropy != null ? Number(c.forecast.prediction_entropy).toFixed(2) : '—'} ({c.forecast.confidence_label || '—'})</td>)}</tr>
                </tbody>
              </table>
            </div>
          </div>
        </Card>
      )}

      {/* Live Hybrid Ensemble What-If Simulator */}
      <Card padding="p-6" className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-line">
          <div className="flex items-start gap-2.5">
            <Sliders className="w-5 h-5 text-accent mt-0.5 shrink-0" />
            <div>
              <h2 className="text-base font-bold text-ink">
                {t.ncrbSimTitle}{selectedDetail ? ` — ${selectedDetail.forecast.district_name}` : ''}
              </h2>
              <p className="text-xs text-ink-secondary mt-0.5">
                Perturb prior-year reported crime volume and execute the live serialized hybrid ensemble (<code className="font-mono text-[11px]">POST /api/ncrb/predict</code>) to inspect individual base-model disagreement, conformal 90% PI, entropy, and latency.
              </p>
            </div>
          </div>
          {simResult && (
            <Badge tone="neutral">
              <span className="font-mono">{simResult.inference_ms.toFixed(1)} ms</span> live
            </Badge>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-4 space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="shock-slider" className="font-semibold text-ink">Prior-Year Volume Shock</label>
                <span className="font-mono font-bold tabular-nums text-accent">
                  {shockPct >= 0 ? `+${shockPct}%` : `${shockPct}%`}
                </span>
              </div>
              <input
                id="shock-slider"
                type="range"
                min={-30}
                max={50}
                step={5}
                value={shockPct}
                onChange={(e) => setShockPct(Number(e.target.value))}
                className="w-full accent-[#175c76]"
              />
              <div className="flex justify-between text-[11px] font-mono text-ink-muted">
                <span>-30%</span>
                <span>Baseline (0%)</span>
                <span>+50%</span>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {[-20, 0, 25, 50].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => {
                    setShockPct(val);
                    runLiveSimulation(val);
                  }}
                  disabled={!selectedDetail || simLoading}
                  className={`px-2.5 py-1 rounded-md border text-xs font-mono transition-colors ${
                    shockPct === val
                      ? 'bg-[#175c76] text-white border-[#175c76]'
                      : 'bg-canvas text-ink border-line-strong hover:bg-subtle'
                  }`}
                >
                  {val >= 0 ? `+${val}%` : `${val}%`}
                </button>
              ))}
            </div>

            <Button
              size="md"
              className="w-full"
              onClick={() => runLiveSimulation()}
              disabled={!selectedDetail || simLoading}
            >
              <Cpu className="w-4 h-4" />
              {simLoading ? 'Running Live Ensemble...' : 'Run Live Ensemble Forecast'}
            </Button>

            {simError && <ErrorState message={simError} />}
          </div>

          <div className="lg:col-span-8">
            {!simResult ? (
              <div className="p-6 rounded-md bg-canvas border border-line text-center text-xs text-ink-secondary">
                Choose a scenario shock and click <strong>Run Live Ensemble Forecast</strong> to query all active base learners on {selectedDetail?.forecast?.district_name || 'the selected district'}.
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
                  <div className="p-3 rounded-md bg-canvas border border-line">
                    <span className="text-[11px] font-sans text-ink-muted block">Baseline 2023</span>
                    <strong className="text-base text-ink">{formatNumber(simResult.baseline_forecast_2023_total)}</strong>
                  </div>
                  <div className="p-3 rounded-md bg-accent-soft/60 border border-accent/30">
                    <span className="text-[11px] font-sans text-ink-secondary block">Scenario 2023</span>
                    <strong className="text-base text-ink">{formatNumber(simResult.forecast_2023_total)}</strong>
                    <span className="block text-[10px] text-ink-muted">
                      {simResult.delta_vs_baseline >= 0 ? '+' : ''}{formatNumber(simResult.delta_vs_baseline)} vs base
                    </span>
                  </div>
                  <div className="p-3 rounded-md bg-canvas border border-line">
                    <span className="text-[11px] font-sans text-ink-muted block">Conformal 90% PI</span>
                    <strong className="text-xs text-ink block mt-1">
                      {formatNumber(simResult.forecast_2023_low_90)}–{formatNumber(simResult.forecast_2023_high_90)}
                    </strong>
                    <span className="text-[10px] text-ink-muted">σ={simResult.ensemble_uncertainty_std.toFixed(3)}</span>
                  </div>
                  <div className="p-3 rounded-md bg-canvas border border-line">
                    <span className="text-[11px] font-sans text-ink-muted block">Confidence &amp; Entropy</span>
                    <div className="mt-0.5 flex items-center gap-1.5">
                      <Badge tone={simResult.confidence_label === 'High' ? 'low' : simResult.confidence_label === 'Moderate' ? 'accent' : 'med'}>
                        {simResult.confidence_label}
                      </Badge>
                    </div>
                    <span className="text-[10px] text-ink-muted block mt-1">H={simResult.prediction_entropy.toFixed(3)}</span>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-3.5 rounded-md bg-canvas border border-line space-y-2">
                    <p className="text-xs font-bold text-ink">Base-Model Predictions (Individual Spread)</p>
                    {Object.entries(simResult.per_model_volume_predictions || {})
                      .sort((a, b) => b[1] - a[1])
                      .map(([name, val]) => {
                        const maxV = Math.max(simResult.forecast_2023_total, ...Object.values(simResult.per_model_volume_predictions || {}), 1);
                        const w = simResult.regression_weights?.[name] ?? 0;
                        return (
                          <div key={name} className="flex items-center gap-2 text-xs">
                            <span className="w-28 truncate text-ink-secondary">
                              {name} <span className="font-mono text-[10px] text-ink-muted">({(w * 100).toFixed(0)}%)</span>
                            </span>
                            <div className="flex-1 h-2 rounded-full bg-subtle overflow-hidden">
                              <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(4, (val / maxV) * 100)}%` }} />
                            </div>
                            <span className="w-16 text-right font-mono tabular-nums text-ink">{formatNumber(val)}</span>
                          </div>
                        );
                      })}
                  </div>

                  <div className="p-3.5 rounded-md bg-canvas border border-line space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-bold text-ink">Risk-Tier Probabilities</p>
                      <Badge tone={simResult.predicted_risk_tier === 'High' ? 'high' : simResult.predicted_risk_tier === 'Medium' ? 'med' : 'low'}>
                        {simResult.predicted_risk_tier}
                      </Badge>
                    </div>
                    {['Low', 'Medium', 'High'].map((tier) => {
                      const p = simResult.tier_probabilities?.[tier] ?? 0;
                      const barColor = tier === 'High' ? 'bg-[#be3422]' : tier === 'Medium' ? 'bg-[#9c5f0c]' : 'bg-[#186954]';
                      return (
                        <div key={tier} className="flex items-center gap-2 text-xs">
                          <span className="w-16 font-medium text-ink-secondary">{tier}</span>
                          <div className="flex-1 h-2.5 rounded-full bg-subtle overflow-hidden">
                            <div className={`h-full rounded-full ${barColor}`} style={{ width: `${Math.max(1, p * 100)}%` }} />
                          </div>
                          <span className="w-12 text-right font-mono tabular-nums text-ink">{(p * 100).toFixed(1)}%</span>
                        </div>
                      );
                    })}
                    <p className="text-[11px] font-mono text-ink-muted pt-1 border-t border-line">
                      Top-25% High-Risk P: {(simResult.high_risk_top25_prob * 100).toFixed(1)}% · Disagreement σ: {simResult.tier_disagreement_std.toFixed(4)}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </Card>

      {/* Hybrid Ensemble Architecture & Validation Report */}
      {ensembleReport && (
        <Card padding="p-6" className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-line">
            <div className="flex items-start gap-2.5">
              <Layers className="w-5 h-5 text-accent mt-0.5 shrink-0" />
              <div>
                <h2 className="text-lg font-bold text-ink">Hybrid Ensemble Architecture &amp; Validation Report</h2>
                <p className="text-xs text-ink-secondary mt-0.5 max-w-3xl">
                  {ensembleReport.cv_strategy}. All hyperparameter tuning, SLSQP weights, meta-learners, calibration, and conformal quantiles were fit strictly inside <span className="font-mono">2018–2021</span>. Untouched <span className="font-mono">2022</span> test set (<span className="font-mono">n=733</span>) evaluated once.
                </p>
              </div>
            </div>
            <Badge tone="low">Zero Panel Leakage</Badge>
          </div>

          {/* Auto-selection verdicts */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-md bg-risk-low-soft/50 border border-risk-low/30 space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-ink inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-risk-low" /> Regression Auto-Selection
                </span>
                <Badge tone="low">{regEns.ensemble_beat_individual ? 'Ensemble Won' : 'Best Individual Retained'}</Badge>
              </div>
              <p className="text-ink-secondary">
                Selected <strong className="text-ink">{regEns.selected_architecture}</strong> vs best individual <strong>{regEns.best_individual}</strong> (Δ OOF RMSE_log = <span className="font-mono font-bold">{regEns.delta_oof_rmse_vs_best_individual.toFixed(4)}</span>).
              </p>
              <p className="text-ink-muted font-mono">
                2022 Test: R²(log)={regEns.selected_test_metrics.r2_log.toFixed(4)} · R²(raw)={regEns.selected_test_metrics.r2_raw.toFixed(4)} · MAE={regEns.selected_test_metrics.mae_raw}
              </p>
            </div>

            <div className="p-4 rounded-md bg-accent-soft/60 border border-accent/30 space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-ink inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-accent" /> Classification Auto-Selection
                </span>
                <Badge tone="accent">{clfEns.ensemble_beat_individual ? 'Ensemble Won' : 'Best Individual Retained'}</Badge>
              </div>
              <p className="text-ink-secondary">
                Selected <strong className="text-ink">{clfEns.selected_architecture}</strong> vs best individual <strong>{clfEns.best_individual}</strong> (Δ OOF Log-Loss = <span className="font-mono font-bold">{clfEns.delta_oof_log_loss_vs_best_individual.toFixed(4)}</span>).
              </p>
              <p className="text-ink-muted font-mono">
                2022 Test: Acc={(clfEns.selected_test_metrics.accuracy * 100).toFixed(2)}% · AUC={clfEns.selected_test_metrics.roc_auc_ovr.toFixed(4)} · ECE={clfEns.selected_test_metrics.ece.toFixed(4)}
              </p>
            </div>
          </div>

          {/* Learned weights + Calibration / Latency Telemetry */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="p-4 rounded-md bg-canvas border border-line space-y-3">
              <h3 className="text-xs font-bold text-ink">Regression OOF SLSQP Weights</h3>
              <WeightBars weights={regEns.oof_weights} colorClass="bg-[#186954]" />
            </div>
            <div className="p-4 rounded-md bg-canvas border border-line space-y-3">
              <h3 className="text-xs font-bold text-ink">3-Class Soft-Vote OOF Weights</h3>
              <WeightBars weights={clfEns.oof_weights} colorClass="bg-accent" />
            </div>
            <div className="p-4 rounded-md bg-canvas border border-line space-y-2.5 text-xs">
              <h3 className="text-xs font-bold text-ink inline-flex items-center gap-1.5">
                <Gauge className="w-3.5 h-3.5 text-accent" /> Uncertainty &amp; Runtime Profile
              </h3>
              <dl className="space-y-1.5 font-mono tabular-nums">
                <div className="flex justify-between gap-2">
                  <dt className="font-sans text-ink-secondary">Conformal 90% PI (2022)</dt>
                  <dd className="text-ink font-semibold">{(regEns.conformal_pi90_coverage_2022 * 100).toFixed(1)}%</dd>
                </div>
                {regEns.conformal_mondrian_strata_coverage_2022 && (
                  <div className="flex justify-between gap-2">
                    <dt className="font-sans text-ink-secondary">Strata (L / M / H)</dt>
                    <dd className="text-ink text-[11px]">
                      {['Low', 'Medium', 'High']
                        .map((k) => (regEns.conformal_mondrian_strata_coverage_2022[k] != null ? `${(regEns.conformal_mondrian_strata_coverage_2022[k] * 100).toFixed(0)}%` : '—'))
                        .join(' / ')}
                    </dd>
                  </div>
                )}
                <div className="flex justify-between gap-2">
                  <dt className="font-sans text-ink-secondary">Post-hoc Calibration</dt>
                  <dd className="text-ink">{clfEns.calibration_method} (ECE {clfEns.selected_test_metrics.ece.toFixed(4)})</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="font-sans text-ink-secondary">Artifact Size / Load</dt>
                  <dd className="text-ink">{ensembleReport.artifact_size_mb} MB / {ensembleReport.artifact_load_ms} ms</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="font-sans text-ink-secondary">Single Latency p50 / p95</dt>
                  <dd className="text-ink">{regEns.latency?.ensemble_single_p50_ms} / {regEns.latency?.ensemble_single_p95_ms} ms</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="font-sans text-ink-secondary">Batch 733 Districts</dt>
                  <dd className="text-ink">{regEns.latency?.ensemble_batch_733_ms} ms</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="font-sans text-ink-secondary">Train Time / Features</dt>
                  <dd className="text-ink">{ensembleReport.training_duration_s}s / {ensembleReport.feature_count} causal</dd>
                </div>
              </dl>
            </div>
          </div>

          {/* Full Comparison Tables (full-width so zero columns clip at 1440px) */}
          <div className="space-y-6">
            <div className="space-y-2">
              <h3 className="text-sm font-bold text-ink">Task 1: Volume Regression — All Models &amp; Ensembles</h3>
              <div className="overflow-x-auto border border-line rounded-md">
                <table className="w-full text-xs text-left">
                  <thead className="bg-subtle text-ink-secondary border-b border-line">
                    <tr>
                      <th className="py-2 px-3">Model / Strategy</th>
                      <th className="py-2 px-2.5">Type</th>
                      <th className="py-2 px-2.5 text-right">OOF RMSE</th>
                      <th className="py-2 px-2.5 text-right">Test R² (log)</th>
                      <th className="py-2 px-2.5 text-right">Test R² (raw)</th>
                      <th className="py-2 px-2.5 text-right">Test MAE</th>
                      <th className="py-2 px-3 text-right">Within ±25%</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line font-mono tabular-nums">
                    {(regEns.comparison_table || []).map((r) => {
                      const isWinner = r.name === regEns.selected_architecture;
                      return (
                        <tr key={r.name} className={isWinner ? 'bg-risk-low-soft/60' : ''}>
                          <td className="py-1.5 px-3 font-sans font-semibold text-ink whitespace-nowrap">
                            {r.name}{isWinner ? ' (Selected)' : ''}
                          </td>
                          <td className="py-1.5 px-2.5 font-sans text-[11px] text-ink-muted whitespace-nowrap">
                            {KIND_LABELS[r.kind] || r.kind}
                          </td>
                          <td className="py-1.5 px-2.5 text-right">{r.oof_rmse_log.toFixed(4)}</td>
                          <td className="py-1.5 px-2.5 text-right font-bold">{r.r2_log.toFixed(4)}</td>
                          <td className="py-1.5 px-2.5 text-right">{r.r2_raw.toFixed(4)}</td>
                          <td className="py-1.5 px-2.5 text-right">{r.mae_raw.toFixed(1)}</td>
                          <td className="py-1.5 px-3 text-right">{(r.within_25pct * 100).toFixed(1)}%</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-sm font-bold text-ink">Task 2: 3-Class Risk Tier — All Models &amp; Ensembles</h3>
              <div className="overflow-x-auto border border-line rounded-md">
                <table className="w-full text-xs text-left">
                  <thead className="bg-subtle text-ink-secondary border-b border-line">
                    <tr>
                      <th className="py-2 px-3">Model / Strategy</th>
                      <th className="py-2 px-2.5">Type</th>
                      <th className="py-2 px-2.5 text-right">OOF Log-Loss</th>
                      <th className="py-2 px-2.5 text-right">Test Acc</th>
                      <th className="py-2 px-2.5 text-right">Macro F1</th>
                      <th className="py-2 px-2.5 text-right">ROC-AUC</th>
                      <th className="py-2 px-2.5 text-right">ECE</th>
                      <th className="py-2 px-3 text-right">Brier</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line font-mono tabular-nums">
                    {(clfEns.comparison_table || []).map((r) => {
                      const isWinner = r.name === clfEns.selected_architecture;
                      return (
                        <tr key={r.name} className={isWinner ? 'bg-accent-soft/60' : ''}>
                          <td className="py-1.5 px-3 font-sans font-semibold text-ink whitespace-nowrap">
                            {r.name}{isWinner ? ' (Selected)' : ''}
                          </td>
                          <td className="py-1.5 px-2.5 font-sans text-[11px] text-ink-muted whitespace-nowrap">
                            {KIND_LABELS[r.kind] || r.kind}
                          </td>
                          <td className="py-1.5 px-2.5 text-right">{r.oof_log_loss != null ? r.oof_log_loss.toFixed(4) : '—'}</td>
                          <td className="py-1.5 px-2.5 text-right font-bold">{(r.accuracy * 100).toFixed(2)}%</td>
                          <td className="py-1.5 px-2.5 text-right">{r.macro_f1.toFixed(4)}</td>
                          <td className="py-1.5 px-2.5 text-right">{r.roc_auc_ovr != null ? r.roc_auc_ovr.toFixed(4) : '—'}</td>
                          <td className="py-1.5 px-2.5 text-right">{r.ece != null ? r.ece.toFixed(4) : '—'}</td>
                          <td className="py-1.5 px-3 text-right">{r.brier != null ? r.brier.toFixed(4) : '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Per-year temporal RMSE diagnostic (COVID 2020 shock) */}
          {regEns.per_year_oof_rmse && (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-accent" />
                <h3 className="text-xs font-bold text-ink">Expanding-Window Temporal OOF RMSE by Validation Year (COVID-19 Shock Audit)</h3>
              </div>
              <div className="overflow-x-auto border border-line rounded-md">
                <table className="w-full text-[11px] font-mono tabular-nums text-right">
                  <thead className="bg-subtle text-ink-secondary border-b border-line">
                    <tr>
                      <th className="py-1.5 px-3 text-left font-sans">Year</th>
                      {Object.keys(Object.values(regEns.per_year_oof_rmse)[0] || {}).map((m) => (
                        <th key={m} className="py-1.5 px-2">{m}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {Object.entries(regEns.per_year_oof_rmse).map(([yr, row]) => (
                      <tr key={yr} className={yr === '2020' ? 'bg-risk-med-soft/40' : ''}>
                        <td className="py-1.5 px-3 text-left font-sans font-semibold text-ink">
                          {yr}{yr === '2020' ? ' (COVID)' : ''}
                        </td>
                        {Object.values(row).map((v, i) => (
                          <td key={i} className="py-1.5 px-2 text-ink-secondary">{Number(v).toFixed(4)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Diversity Matrices */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <DiversityTable
              title="Regression Residual Correlation Matrix (Lower = More Diverse)"
              subtitle="Computed on strictly out-of-sample temporal OOF residuals (2019–2021)"
              models={regEns.diversity_matrix?.models}
              matrix={regEns.diversity_matrix?.residual_corr}
              mode="corr"
            />
            <DiversityTable
              title="Classification Disagreement Rate Matrix (Higher = More Diverse)"
              subtitle="Share of temporal OOF districts where two models assign different risk tiers"
              models={clfEns.diversity_matrix?.models}
              matrix={clfEns.diversity_matrix?.disagreement_rate}
              mode="disagree"
            />
          </div>

          {/* Category-Head Temporal-CV Ensembles */}
          {ensembleReport.category_ensembles && (
            <div className="space-y-2">
              <h3 className="text-xs font-bold text-ink">Task 4: Category-Head Temporal-CV Ensembles (vs Single RidgeCV)</h3>
              <div className="overflow-x-auto border border-line rounded-md">
                <table className="w-full text-xs text-left">
                  <thead className="bg-subtle text-ink-secondary border-b border-line">
                    <tr>
                      <th className="py-1.5 px-3">Category Head</th>
                      <th className="py-1.5 px-2.5 text-right">Ridge R² (log)</th>
                      <th className="py-1.5 px-2.5 text-right">Ensemble R² (log)</th>
                      <th className="py-1.5 px-2.5 text-right">Δ R²</th>
                      <th className="py-1.5 px-2.5 text-right">MAE</th>
                      <th className="py-1.5 px-3">Active Weights</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line font-mono tabular-nums">
                    {Object.entries(ensembleReport.category_ensembles).map(([cat, cm]) => (
                      <tr key={cat}>
                        <td className="py-1.5 px-3 font-sans font-semibold text-ink">{cat.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase())}</td>
                        <td className="py-1.5 px-2.5 text-right text-ink-secondary">{cm.ridge_test_r2_log.toFixed(4)}</td>
                        <td className="py-1.5 px-2.5 text-right font-bold text-ink">{cm.ensemble_test_r2_log.toFixed(4)}</td>
                        <td className={`py-1.5 px-2.5 text-right ${cm.delta_test_r2_log >= 0 ? 'text-risk-low' : 'text-risk-high'}`}>
                          {cm.delta_test_r2_log >= 0 ? `+${cm.delta_test_r2_log.toFixed(4)}` : cm.delta_test_r2_log.toFixed(4)}
                        </td>
                        <td className="py-1.5 px-2.5 text-right">{cm.ensemble_test_mae_raw.toFixed(1)}</td>
                        <td className="py-1.5 px-3 font-sans text-[11px] text-ink-muted">
                          {Object.entries(cm.weights || {}).map(([n, w]) => `${n} ${(w * 100).toFixed(0)}%`).join(' · ')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            {binEns && (
              <div className="p-3.5 rounded-md bg-canvas border border-line leading-relaxed">
                <strong className="text-ink">Task 3 — {binEns.architecture}:</strong>{' '}
                Threshold ≥{formatNumber(binEns.threshold_volume_p75)} cases/yr · Acc <span className="font-mono font-bold">{(binEns.accuracy * 100).toFixed(2)}%</span> · F1 <span className="font-mono">{binEns.f1_score.toFixed(3)}</span> · AUC <span className="font-mono font-bold">{binEns.roc_auc.toFixed(4)}</span> · Brier <span className="font-mono">{binEns.brier?.toFixed(4)}</span>.
              </div>
            )}
            {histVal?.available && (
              <div className="p-3.5 rounded-md bg-risk-low-soft/40 border border-risk-low/30 leading-relaxed">
                <strong className="text-ink">Independent 14-Year IPC Check (2001–2012 → 2013–2014):</strong>{' '}
                HistGB R²(log) <span className="font-mono font-bold">{histVal.regression_histgb.r2_log.toFixed(4)}</span> ({(histVal.regression_histgb.within_25pct * 100).toFixed(1)}% within ±25%) · 3-Class Acc <span className="font-mono font-bold">{(histVal.tier_classification_3class.accuracy * 100).toFixed(2)}%</span> · AUC <span className="font-mono font-bold">{histVal.tier_classification_3class.roc_auc_ovr.toFixed(4)}</span>.
              </div>
            )}
          </div>

          <p className="text-[11px] text-ink-muted border-t border-line pt-3">
            <strong>CV Leakage Audit Note:</strong> {ensembleReport.cv_audit_note}
          </p>
        </Card>
      )}

      {historical?.available && (
        <Card padding="p-5" className="space-y-4">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-sm font-bold text-ink">{t.ncrbArchiveTitle}</h2>
              <p className="text-xs text-ink-secondary">{formatNumber(historical.rows)} cleaned district-year rows (TOTAL summary rows excluded; archive (4) duplicate skipped)</p>
            </div>
            <Badge tone="neutral">Archive 3</Badge>
          </div>
          <div className="h-56">
            <Line
              data={{
                labels: historical.series.map((s) => String(s.year)),
                datasets: [
                  {
                    label: 'Total IPC Crimes',
                    data: historical.series.map((s) => s.total_ipc),
                    borderColor: ct.accent,
                    backgroundColor: `${ct.accent}20`,
                    fill: true,
                    tension: 0.25,
                    pointRadius: 3,
                  },
                ],
              }}
              options={{ responsive: true, maintainAspectRatio: false, animation: false, layout: chartLayout, plugins: { legend: { display: false } }, scales: axisOpts }}
            />
          </div>
        </Card>
      )}
    </div>
  );
}
