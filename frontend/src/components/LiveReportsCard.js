import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RealtimeProvider, useLiveQuery } from '@neon/realtime-react';
import { FileWarning } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import {
  fetchNeonReports,
  fetchSealedReports,
  getRealtimeClient,
  isNeonFunctionEnabled,
  isNeonRealtimeEnabled,
} from '../lib/neon';
import { formatTimestamp } from '../utils/format';
import { Badge, Card, EmptyState } from './ui';

const WS_CONNECT_TIMEOUT_MS = 6000;
const PROXY_POLL_INTERVAL_MS = 15000;

function ReportsTable({ reports, t }) {
  if (!reports || reports.length === 0) {
    return (
      <EmptyState
        icon={FileWarning}
        title={t.noReportsTitle}
        description={t.noReportsDesc}
        action={
          <Link
            to="/emergency"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border border-line-strong bg-surface hover:bg-subtle text-ink"
          >
            {t.openReportForm}
          </Link>
        }
      />
    );
  }

  return (
    <div className="overflow-x-auto border border-line rounded-md">
      <table className="w-full text-left text-xs">
        <thead className="bg-subtle text-ink-secondary font-semibold border-b border-line">
          <tr>
            <th className="py-2.5 px-3">{t.tblType}</th>
            <th className="py-2.5 px-3">{t.tblArea}</th>
            <th className="py-2.5 px-3">{t.tblSeverity}</th>
            <th className="py-2.5 px-3">{t.tblStatus}</th>
            <th className="py-2.5 px-3 text-right">{t.tblTime}</th>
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
                {formatTimestamp(r.created_at || r.timestamp)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CardHeader({ badgeTone, badgeLabel, totalCount, extStats, t }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <div className="flex items-center gap-2 flex-wrap">
          <h2 className="text-base font-bold text-ink">{t.reportsTitle}</h2>
          <Badge tone={badgeTone}>{badgeLabel}</Badge>
        </div>
        <p className="text-xs text-ink-secondary mt-0.5">
          {totalCount} {totalCount === 1 ? 'report' : 'reports'} persisted ·{' '}
          {extStats?.realtime_data?.predictions_logged ?? 0}{' '}
          {(extStats?.realtime_data?.predictions_logged ?? 0) === 1 ? 'lookup' : 'lookups'} logged ·{' '}
          {extStats?.realtime_data?.active_sos_alerts ?? 0} active SOS
        </p>
      </div>
      <Link to="/emergency" className="text-xs font-semibold text-accent hover:underline whitespace-nowrap">
        {t.submitReportLink}
      </Link>
    </div>
  );
}

function LiveReportsSubscriber({ sealedQuery, fallbackReports, extStats, onModeChange, t }) {
  const refreshQuery = useCallback(() => fetchSealedReports(), []);
  const { data, status } = useLiveQuery(sealedQuery, { refreshQuery });

  useEffect(() => {
    onModeChange(status);
  }, [status, onModeChange]);

  const rows = status === 'error' || data === undefined ? fallbackReports : data;
  const totalCount =
    status === 'live' && data !== undefined
      ? data.length
      : extStats?.realtime_data?.user_reports ?? fallbackReports.length;

  return (
    <>
      <CardHeader
        badgeTone={status === 'live' ? 'low' : status === 'stale' ? 'med' : 'neutral'}
        badgeLabel={status === 'live' ? 'Live via Neon' : status === 'stale' ? 'Reconnecting' : 'Connecting…'}
        totalCount={totalCount}
        extStats={extStats}
        t={t}
      />
      <ReportsTable reports={rows} t={t} />
    </>
  );
}

export default function LiveReportsCard({ fallbackReports, extStats }) {
  const { t } = useLanguage();
  const [sealedQuery, setSealedQuery] = useState(null);
  const [liveStatus, setLiveStatus] = useState('idle');
  const [useProxyFallback, setUseProxyFallback] = useState(!isNeonRealtimeEnabled);
  const [polledReports, setPolledReports] = useState(null);
  const [pollOk, setPollOk] = useState(false);
  const realtimeClient = isNeonRealtimeEnabled ? getRealtimeClient() : null;

  useEffect(() => {
    if (!isNeonRealtimeEnabled) return undefined;
    let active = true;
    fetchSealedReports()
      .then((sealed) => {
        if (active && sealed?.capability) {
          setSealedQuery(sealed);
        } else if (active) {
          setUseProxyFallback(true);
        }
      })
      .catch(() => {
        if (active) setUseProxyFallback(true);
      });
    return () => {
      active = false;
    };
  }, []);

  // Switch seamlessly to same-origin proxy polling if direct Neon Realtime WSS
  // is blocked by ISP/router DNS or fails to connect.
  useEffect(() => {
    if (useProxyFallback || !isNeonRealtimeEnabled) return undefined;
    if (liveStatus === 'live') return undefined;
    if (liveStatus === 'error') {
      setUseProxyFallback(true);
      return undefined;
    }
    const timer = setTimeout(() => {
      setUseProxyFallback(true);
    }, WS_CONNECT_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [liveStatus, useProxyFallback]);

  useEffect(() => {
    if (!useProxyFallback || !isNeonFunctionEnabled) return undefined;
    let active = true;
    const poll = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      fetchNeonReports(5)
        .then((res) => {
          if (active && res?.success && Array.isArray(res.reports)) {
            setPolledReports(res.reports);
            setPollOk(true);
          }
        })
        .catch(() => {
          if (active) setPollOk(false);
        });
    };
    poll();
    const id = setInterval(poll, PROXY_POLL_INTERVAL_MS);
    const onVis = () => {
      if (document.visibilityState === 'visible') poll();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      active = false;
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [useProxyFallback]);

  if (!useProxyFallback && realtimeClient && sealedQuery && liveStatus !== 'error') {
    return (
      <Card className="lg:col-span-2 space-y-4" padding="p-5">
        <RealtimeProvider client={realtimeClient}>
          <LiveReportsSubscriber
            sealedQuery={sealedQuery}
            fallbackReports={fallbackReports}
            extStats={extStats}
            onModeChange={setLiveStatus}
            t={t}
          />
        </RealtimeProvider>
      </Card>
    );
  }

  const rows = polledReports ?? fallbackReports;
  const totalCount =
    extStats?.realtime_data?.user_reports ?? rows.length;

  return (
    <Card className="lg:col-span-2 space-y-4" padding="p-5">
      <CardHeader
        badgeTone={pollOk ? 'accent' : 'neutral'}
        badgeLabel={pollOk ? 'Live sync (15s)' : 'API snapshot'}
        totalCount={totalCount}
        extStats={extStats}
        t={t}
      />
      <ReportsTable reports={rows} t={t} />
    </Card>
  );
}
