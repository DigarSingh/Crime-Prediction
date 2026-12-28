import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Compass,
  FileWarning,
  Map as MapIcon,
  PhoneCall,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { api, extractErrorMessage } from '../api/client';
import { formatNumber, formatTimestamp } from '../utils/format';
import CrimeCharts from './CrimeCharts';
import CrimeHeatmap from './CrimeHeatmap';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  Skeleton,
  StatCell,
} from './ui';

export default function Dashboard() {
  const [stats, setStats] = useState(null);
  const [extStats, setExtStats] = useState(null);
  const [modelInfo, setModelInfo] = useState(null);
  const [ncrbSummary, setNcrbSummary] = useState(null);
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [statsRes, extRes, modelRes, repRes, ncrbRes] = await Promise.all([
        api.get('/statistics'),
        api.get('/api/statistics'),
        api.get('/api/model-info'),
        api.get('/api/user-reports?limit=5'),
        api.get('/api/ncrb/overview').catch(() => null),
      ]);
      setStats(statsRes.data?.statistics || null);
      setExtStats(extRes.data?.statistics || null);
      setModelInfo(modelRes.data || null);
      setReports(repRes.data?.reports || []);
      setNcrbSummary(ncrbRes?.data || null);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const holdout = modelInfo?.metrics?.temporal_holdout;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Operations Overview"
        description="Live summary of indexed incident records, spatial geofences, emergency readiness, and transparent model diagnostics across Indian jurisdictions."
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={loadData} disabled={loading}>
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
            <Link
              to="/predict"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#175c76] hover:bg-[#11475c] text-white text-sm font-semibold transition-colors"
            >
              <Compass className="w-4 h-4" />
              Run Risk Check
            </Link>
            <Link
              to="/emergency"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#be3422] hover:bg-[#9f291a] text-white text-sm font-semibold transition-colors"
            >
              <PhoneCall className="w-4 h-4" />
              Emergency 112
            </Link>
          </>
        }
      />

      {error && <ErrorState message={error} onRetry={loadData} />}

      {/* Ruled KPI Strip */}
      <section aria-label="Key platform metrics" className="border border-line rounded-lg overflow-hidden shadow-plane bg-line grid grid-cols-2 lg:grid-cols-4 gap-px">
        {loading ? (
          Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="bg-surface p-5 space-y-3">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-7 w-20" />
              <Skeleton className="h-3 w-32" />
            </div>
          ))
        ) : (
          <>
            <StatCell
              label="Indexed Incident Records"
              value={formatNumber(stats?.total_crimes)}
              detail={`${formatNumber(stats?.raw_crimes)} base + ${formatNumber(stats?.synthetic_extension_crimes)} Dehradun ext.`}
            />
            <StatCell
              label="Monitored Geofences"
              value={formatNumber(stats?.high_risk_zones)}
              tone="med"
              detail={`${stats?.cities_count ?? 0} cities · ${stats?.reporting_period || '2020 - 2024'}`}
            />
            <StatCell
              label="Historical Clearance"
              value={stats?.clearance_rate_pct != null ? `${stats.clearance_rate_pct.toFixed(1)}%` : '—'}
              tone="low"
              detail="Computed from Case Closed field"
            />
            <StatCell
              label="NCRB ML Accuracy"
              value={
                ncrbSummary?.model_summary?.tier_accuracy != null
                  ? `${(ncrbSummary.model_summary.tier_accuracy * 100).toFixed(1)}%`
                  : holdout?.roc_auc != null
                  ? `AUC ${holdout.roc_auc.toFixed(3)}`
                  : 'Offline'
              }
              tone="accent"
              detail={
                ncrbSummary?.model_summary?.r2_log != null
                  ? `R² ${ncrbSummary.model_summary.r2_log.toFixed(3)} · ${ncrbSummary.summary?.districts_count ?? 0} real districts`
                  : `${modelInfo?.feature_count ?? 0} pre-crime features`
              }
            />
          </>
        )}
      </section>

      {/* Main Split: Spatial Map Preview & Category Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2 flex flex-col gap-4" padding="p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-ink">National Crime Hotspot Distribution</h2>
              <p className="text-xs text-ink-secondary mt-0.5">
                Circle area and color scale with empirical city record count (click any node to inspect).
              </p>
            </div>
            <Link
              to="/heatmap"
              className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline whitespace-nowrap"
            >
              Full Map
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="h-[340px] rounded-md overflow-hidden border border-line">
            <CrimeHeatmap />
          </div>
        </Card>

        <Card className="flex flex-col justify-between gap-4" padding="p-5">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-ink">Offense Categories</h2>
                <p className="text-xs text-ink-secondary mt-0.5">Normalized from source records</p>
              </div>
              <Badge tone="neutral">Live CSV</Badge>
            </div>
            {loading ? (
              <Skeleton className="h-60 w-full" />
            ) : (
              <CrimeCharts
                data={stats?.crime_types}
                type="bar"
                ariaLabel="Bar chart of crime records by normalized offense category"
              />
            )}
          </div>
          <Link
            to="/analytics"
            className="inline-flex items-center justify-center gap-1.5 w-full py-2 text-xs font-semibold rounded-md border border-line-strong bg-canvas hover:bg-subtle text-ink transition-colors"
          >
            Inspect Full Analytics &amp; ML Benchmarks
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </Card>
      </div>

      {/* Bottom Split: Community Reports & Quick Operational Workflows */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2 space-y-4" padding="p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-ink">Recent Community Incident Reports</h2>
              <p className="text-xs text-ink-secondary mt-0.5">
                {extStats?.realtime_data?.user_reports ?? reports.length} {(extStats?.realtime_data?.user_reports ?? reports.length) === 1 ? 'report' : 'reports'} persisted ·{' '}
                {extStats?.realtime_data?.predictions_logged ?? 0} {(extStats?.realtime_data?.predictions_logged ?? 0) === 1 ? 'lookup' : 'lookups'} logged ·{' '}
                {extStats?.realtime_data?.active_sos_alerts ?? 0} active SOS
              </p>
            </div>
            <Link to="/emergency" className="text-xs font-semibold text-accent hover:underline whitespace-nowrap">
              Submit Report
            </Link>
          </div>

          {reports.length === 0 ? (
            <EmptyState
              icon={FileWarning}
              title="No community reports submitted yet"
              description="Anonymous citizen safety reports filed from the Emergency page appear here for situational awareness and admin review."
              action={
                <Link
                  to="/emergency"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border border-line-strong bg-surface hover:bg-subtle text-ink"
                >
                  Open Report Form
                </Link>
              }
            />
          ) : (
            <div className="overflow-x-auto border border-line rounded-md">
              <table className="w-full text-left text-xs">
                <thead className="bg-subtle text-ink-secondary font-semibold border-b border-line">
                  <tr>
                    <th className="py-2.5 px-3">Type</th>
                    <th className="py-2.5 px-3">Area</th>
                    <th className="py-2.5 px-3">Severity</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {reports.map((r) => (
                    <tr key={r.id} className="hover:bg-canvas/70">
                      <td className="py-2.5 px-3 font-semibold text-ink">{r.incident_type}</td>
                      <td className="py-2.5 px-3 text-ink-secondary">{r.locality || r.city || '—'}</td>
                      <td className="py-2.5 px-3">
                        <Badge tone={r.severity === 'HIGH' || r.severity === 'CRITICAL' ? 'high' : r.severity === 'LOW' ? 'low' : 'med'}>
                          {r.severity}
                        </Badge>
                      </td>
                      <td className="py-2.5 px-3">
                        <Badge tone={r.verified ? 'low' : 'neutral'}>{r.status}</Badge>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-ink-muted whitespace-nowrap">
                        {formatTimestamp(r.timestamp)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card className="space-y-3" padding="p-5">
          <h2 className="text-base font-bold text-ink">Statistical Transparency</h2>
          <p className="text-xs text-ink-secondary leading-relaxed">
            This platform reports evaluated out-of-sample metrics without inflation. Because the underlying benchmark CSV assigns crime categories and timestamps uniformly, violent-share classification sits near baseline (ROC-AUC ~0.49), while daily city incident volume forecasting captures real geographic signal (R² ~0.43).
          </p>
          <div className="pt-2 space-y-2 border-t border-line">
            <Link to="/ncrb" className="flex items-center justify-between py-2 px-3 rounded-md bg-accent-soft/60 hover:bg-accent-soft border border-accent/30 text-xs font-semibold text-ink transition-colors">
              <span className="inline-flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-accent" /> Open NCRB District ML Forecasts</span>
              <ArrowRight className="w-3.5 h-3.5 text-accent" />
            </Link>
            <Link to="/predict" className="flex items-center justify-between py-2 px-3 rounded-md bg-canvas hover:bg-subtle border border-line text-xs font-semibold text-ink transition-colors">
              <span className="inline-flex items-center gap-2"><Compass className="w-4 h-4 text-accent" /> Check Neighborhood Risk</span>
              <ArrowRight className="w-3.5 h-3.5 text-ink-muted" />
            </Link>
            <Link to="/heatmap" className="flex items-center justify-between py-2 px-3 rounded-md bg-canvas hover:bg-subtle border border-line text-xs font-semibold text-ink transition-colors">
              <span className="inline-flex items-center gap-2"><MapIcon className="w-4 h-4 text-accent" /> Explore Geofence Layers</span>
              <ArrowRight className="w-3.5 h-3.5 text-ink-muted" />
            </Link>
            <Link to="/about" className="flex items-center justify-between py-2 px-3 rounded-md bg-canvas hover:bg-subtle border border-line text-xs font-semibold text-ink transition-colors">
              <span className="inline-flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-risk-low" /> Read Responsible AI Charter</span>
              <ArrowRight className="w-3.5 h-3.5 text-ink-muted" />
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
