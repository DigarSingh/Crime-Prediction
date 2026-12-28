import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RealtimeProvider, useLiveQuery } from '@neon/realtime-react';
import { FileWarning } from 'lucide-react';
import { fetchSealedReports, getRealtimeClient, isNeonRealtimeEnabled } from '../lib/neon';
import { formatTimestamp } from '../utils/format';
import { Badge, Card, EmptyState } from './ui';

function ReportsTable({ reports }) {
  if (!reports || reports.length === 0) {
    return (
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
    );
  }

  return (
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
                {formatTimestamp(r.created_at || r.timestamp)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function LiveReportsSubscriber({ sealedQuery, fallbackReports, extStats, onModeChange }) {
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
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base font-bold text-ink">Recent Community Incident Reports</h2>
            <Badge tone={status === 'live' ? 'low' : status === 'stale' ? 'med' : 'neutral'}>
              {status === 'live' ? 'Live via Neon' : status === 'stale' ? 'Reconnecting' : 'API snapshot'}
            </Badge>
          </div>
          <p className="text-xs text-ink-secondary mt-0.5">
            {totalCount} {totalCount === 1 ? 'report' : 'reports'} persisted ·{' '}
            {extStats?.realtime_data?.predictions_logged ?? 0}{' '}
            {(extStats?.realtime_data?.predictions_logged ?? 0) === 1 ? 'lookup' : 'lookups'} logged ·{' '}
            {extStats?.realtime_data?.active_sos_alerts ?? 0} active SOS
          </p>
        </div>
        <Link to="/emergency" className="text-xs font-semibold text-accent hover:underline whitespace-nowrap">
          Submit Report
        </Link>
      </div>
      <ReportsTable reports={rows} />
    </>
  );
}

export default function LiveReportsCard({ fallbackReports, extStats }) {
  const [sealedQuery, setSealedQuery] = useState(null);
  const [liveStatus, setLiveStatus] = useState('idle');
  const realtimeClient = isNeonRealtimeEnabled ? getRealtimeClient() : null;

  useEffect(() => {
    if (!isNeonRealtimeEnabled) return undefined;
    let active = true;
    fetchSealedReports()
      .then((sealed) => {
        if (active && sealed?.capability) setSealedQuery(sealed);
      })
      .catch(() => {
        if (active) setLiveStatus('error');
      });
    return () => {
      active = false;
    };
  }, []);

  if (realtimeClient && sealedQuery && liveStatus !== 'error') {
    return (
      <Card className="lg:col-span-2 space-y-4" padding="p-5">
        <RealtimeProvider client={realtimeClient}>
          <LiveReportsSubscriber
            sealedQuery={sealedQuery}
            fallbackReports={fallbackReports}
            extStats={extStats}
            onModeChange={setLiveStatus}
          />
        </RealtimeProvider>
      </Card>
    );
  }

  return (
    <Card className="lg:col-span-2 space-y-4" padding="p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base font-bold text-ink">Recent Community Incident Reports</h2>
            <Badge tone="neutral">API snapshot</Badge>
          </div>
          <p className="text-xs text-ink-secondary mt-0.5">
            {extStats?.realtime_data?.user_reports ?? fallbackReports.length}{' '}
            {(extStats?.realtime_data?.user_reports ?? fallbackReports.length) === 1 ? 'report' : 'reports'} persisted ·{' '}
            {extStats?.realtime_data?.predictions_logged ?? 0}{' '}
            {(extStats?.realtime_data?.predictions_logged ?? 0) === 1 ? 'lookup' : 'lookups'} logged ·{' '}
            {extStats?.realtime_data?.active_sos_alerts ?? 0} active SOS
          </p>
        </div>
        <Link to="/emergency" className="text-xs font-semibold text-accent hover:underline whitespace-nowrap">
          Submit Report
        </Link>
      </div>
      <ReportsTable reports={fallbackReports} />
    </Card>
  );
}
