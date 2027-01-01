import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Compass,
  Map as MapIcon,
  PhoneCall,
  RefreshCw,
  Route,
  ShieldCheck,
} from 'lucide-react';
import { api, extractErrorMessage } from '../api/client';
import { useLanguage } from '../context/LanguageContext';
import { formatNumber } from '../utils/format';
import CrimeCharts from './CrimeCharts';
import CrimeHeatmap from './CrimeHeatmap';
import LiveReportsCard from './LiveReportsCard';
import {
  Badge,
  Button,
  Card,
  ErrorState,
  PageHeader,
  Skeleton,
  StatCell,
} from './ui';

export default function Dashboard() {
  const { lang, t } = useLanguage();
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
    <div className="dashboard grid min-w-0 gap-4 sm:gap-6 lg:grid-cols-3">
      <div className="hidden lg:block lg:col-span-3">
        <PageHeader
          title={t.dashTitle}
          description={t.dashDesc}
          actions={
            <>
              <Button variant="secondary" size="sm" onClick={loadData} disabled={loading}>
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                {t.refresh}
              </Button>
              <Link
                to="/predict"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#175c76] hover:bg-[#11475c] text-white text-sm font-semibold transition-colors"
              >
                <Compass className="w-4 h-4" />
                {t.runRiskCheck}
              </Link>
              <Link
                to="/emergency"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#be3422] hover:bg-[#9f291a] text-white text-sm font-semibold transition-colors"
              >
                <PhoneCall className="w-4 h-4" />
                {t.emergencyBtn}
              </Link>
            </>
          }
        />
      </div>
      <section className="home-summary lg:hidden space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-[21px] font-bold tracking-tight leading-tight">{t.dashTitle}</h1>
            <p className="mt-1 text-xs text-ink-secondary">
              {stats ? `${stats.cities_count} ${t.cities} · ${stats.reporting_period || '2020 – 2024'}` : t.brandSub}
            </p>
          </div>
          <button aria-label={t.refresh} disabled={loading} onClick={loadData}
            className="grid place-items-center rounded-full shrink-0 h-11 w-11 bg-surface border border-line text-ink-secondary">
            <RefreshCw size={17} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
        <div className="home-actions grid grid-cols-2 gap-3">
          <Link to="/safe-route"><Route size={18} />{lang === 'en' ? 'Plan route' : t.nav['/safe-route']}</Link>
          <Link to="/predict"><Compass size={18} />{lang === 'en' ? 'Check risk' : t.runRiskCheck}</Link>
        </div>
      </section>
      {error && <div className="home-error lg:col-span-3"><ErrorState message={error} onRetry={loadData} /></div>}

      {/* Ruled KPI Strip */}
      <section aria-label="Key platform metrics" className="home-stats lg:col-span-3 border border-line rounded-lg overflow-hidden shadow-plane bg-line grid grid-cols-2 lg:grid-cols-4 gap-px">
        {loading ? (
          Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="bg-surface p-5 space-y-3">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-7 w-20" />
              <Skeleton className="h-3 w-24" />
            </div>
          ))
        ) : (
          <>
            <StatCell
              label={lang === 'en' ? <><span className="lg:hidden">Incident records</span><span className="hidden lg:inline">{t.kpiIndexed}</span></> : t.kpiIndexed}
              value={formatNumber(stats?.total_crimes)}
              detail={`${formatNumber(stats?.raw_crimes)} base + ${formatNumber(stats?.synthetic_extension_crimes)} synthetic`}
            />
            <StatCell
              label={lang === 'en' ? <><span className="lg:hidden">Geofences</span><span className="hidden lg:inline">{t.kpiGeofences}</span></> : t.kpiGeofences}
              value={formatNumber(stats?.high_risk_zones)}
              tone="med"
              detail={`${stats?.cities_count ?? 0} cities · ${stats?.reporting_period || '2020 - 2024'}`}
            />
            <StatCell
              label={t.kpiClearance}
              value={stats?.clearance_rate_pct != null ? `${stats.clearance_rate_pct.toFixed(1)}%` : '—'}
              tone="low"
              detail={t.kpiClearanceSub}
            />
            <StatCell
              label={t.kpiNcrbAcc}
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

      <Card className="home-map lg:col-span-2 flex flex-col lg:gap-4" padding="lg:p-5">
        <div className="flex items-center justify-between gap-3 px-4 py-1 lg:p-0">
          <div>
            <h2 className="text-base font-bold text-ink"><span className="lg:hidden">{lang === 'en' ? 'City hotspots' : t.nav['/heatmap']}</span><span className="hidden lg:inline">{t.hotspotCardTitle}</span></h2>
            <p className="hidden lg:block text-xs text-ink-secondary mt-0.5">
              {t.hotspotCardDesc}
            </p>
          </div>
          <Link
            to="/heatmap"
            className="inline-flex items-center gap-1 min-h-11 text-xs font-semibold text-accent hover:underline whitespace-nowrap"
          >
            {t.fullMap}
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
        <div className="home-map-view isolate overflow-hidden lg:rounded-md lg:border border-line">
          <CrimeHeatmap />
        </div>
        <p className="px-4 py-3 text-xs text-ink-secondary lg:hidden">
          {lang === 'en' ? 'Larger dots show more recorded incidents.' : t.hotspotCardDesc}
        </p>
      </Card>
      <Card className="flex flex-col justify-between gap-4" padding="p-5">
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-ink">{t.offenseTitle}</h2>
              <p className="text-xs text-ink-secondary mt-0.5">{t.offenseDesc}</p>
            </div>
            <Badge tone="neutral" className="whitespace-nowrap shrink-0">{t.liveCsv}</Badge>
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
          {t.inspectAnalytics}
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </Card>
      {/* Bottom Split: Community Reports & Quick Operational Workflows */}
      <div className="grid grid-cols-1 lg:grid-cols-3 lg:col-span-3 gap-4 lg:gap-6">
        <LiveReportsCard fallbackReports={reports} extStats={extStats} />

        <Card className="space-y-3" padding="p-5">
          <h2 className="text-base font-bold text-ink">{t.transparencyTitle}</h2>
          <p className="text-xs text-ink-secondary leading-relaxed">
            {t.transparencyBody}
          </p>
          <div className="pt-2 space-y-2 border-t border-line">
            <Link to="/ncrb" className="flex items-center justify-between py-2 px-3 rounded-md bg-accent-soft/60 hover:bg-accent-soft border border-accent/30 text-xs font-semibold text-ink transition-colors">
              <span className="inline-flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-accent" /> {t.quickNcrb}</span>
              <ArrowRight className="w-3.5 h-3.5 text-accent" />
            </Link>
            <Link to="/predict" className="flex items-center justify-between py-2 px-3 rounded-md bg-canvas hover:bg-subtle border border-line text-xs font-semibold text-ink transition-colors">
              <span className="inline-flex items-center gap-2"><Compass className="w-4 h-4 text-accent" /> {t.quickPredict}</span>
              <ArrowRight className="w-3.5 h-3.5 text-ink-muted" />
            </Link>
            <Link to="/heatmap" className="flex items-center justify-between py-2 px-3 rounded-md bg-canvas hover:bg-subtle border border-line text-xs font-semibold text-ink transition-colors">
              <span className="inline-flex items-center gap-2"><MapIcon className="w-4 h-4 text-accent" /> {t.quickHeatmap}</span>
              <ArrowRight className="w-3.5 h-3.5 text-ink-muted" />
            </Link>
            <Link to="/about" className="flex items-center justify-between py-2 px-3 rounded-md bg-canvas hover:bg-subtle border border-line text-xs font-semibold text-ink transition-colors">
              <span className="inline-flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-risk-low" /> {t.quickAbout}</span>
              <ArrowRight className="w-3.5 h-3.5 text-ink-muted" />
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
