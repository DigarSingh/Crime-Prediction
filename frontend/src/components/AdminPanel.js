import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Lock,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Upload,
  XCircle,
} from 'lucide-react';
import { api, API_URL, clearAdminSessionToken, extractErrorMessage, setAdminSessionToken } from '../api/client';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { downloadBlob } from '../utils/export';
import { formatNumber, formatTimestamp } from '../utils/format';
import { Badge, Button, Card, EmptyState, ErrorState, PageHeader, Skeleton, StatCell } from './ui';

function ForecastValidation() {
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function score(event) {
    event.preventDefault();
    const file = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const { data } = await api.post('/api/admin/ncrb/ingest-actuals', file, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setResult(data.report);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return <Card className="space-y-3 text-sm text-ink-secondary">
    <h2 className="font-bold text-ink">Validate the 2023 district forecasts</h2>
    <p className="text-xs">Use verified 2023 district totals with the same category definitions. Remove any unfilled rows. Scoring replaces the public validation report and leaves the model unchanged.</p>
    <a className="underline text-accent" href={API_URL + '/api/ncrb/actuals-template'}>Download district template</a>
    <form onSubmit={score} className="flex items-center gap-3 flex-wrap">
      <input type="file" required name="file" accept=".csv" aria-label="2023 district actuals" className="max-w-full" />
      <Button disabled={busy} type="submit">{busy ? 'Scoring…' : 'Score and publish report'}</Button>
    </form>
    {error && <p role="alert" className="text-risk-high">{error}</p>}
    {result && <p role="status">{result.drift_status} · {result.matched_districts} of {result.forecast_districts_total} districts matched · {result.unmatched_actuals} unmatched rows · Mean absolute error {result.metrics.mae_raw} · Previous-year baseline {result.metrics.persistence_mae ?? 'unavailable'} · 90% interval coverage {(100 * result.metrics.pi90_actual_coverage).toFixed(1)}%</p>}
  </Card>;
}

export default function AdminPanel() {
  const { notify } = useToast();
  const { t } = useLanguage();
  const [authState, setAuthState] = useState({ loading: true, configured: true, authenticated: false, user: null });
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState(null);

  const [overview, setOverview] = useState(null);
  const [modelInfo, setModelInfo] = useState(null);
  const [health, setHealth] = useState(null);
  const [digests, setDigests] = useState([]);
  const [generatingDigest, setGeneratingDigest] = useState(false);
  const [dataLoading, setDataLoading] = useState(false);

  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState(null);
  const [uploadError, setUploadError] = useState(null);

  const checkSession = useCallback(async () => {
    try {
      const res = await api.get('/api/auth/status');
      setAuthState({
        loading: false,
        configured: Boolean(res.data?.configured),
        authenticated: Boolean(res.data?.authenticated),
        user: res.data?.user || null,
      });
    } catch {
      setAuthState({ loading: false, configured: false, authenticated: false, user: null });
    }
  }, []);

  const loadOverview = useCallback(async () => {
    setDataLoading(true);
    try {
      const [ov, mi, hl, dg] = await Promise.all([
        api.get('/api/admin/overview'),
        api.get('/api/model-info'),
        api.get('/api/health'),
        api.get('/api/admin/digests').catch(() => ({ data: { digests: [] } })),
      ]);
      setOverview(ov.data || null);
      setModelInfo(mi.data || null);
      setHealth(hl.data || null);
      setDigests(Array.isArray(dg.data?.digests) ? dg.data.digests : []);
    } catch (err) {
      if (err?.response?.status === 401) {
        clearAdminSessionToken();
        setAuthState((prev) => ({ ...prev, authenticated: false, user: null }));
      } else {
        notify(extractErrorMessage(err), 'error');
      }
    } finally {
      setDataLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    checkSession();
  }, [checkSession]);

  useEffect(() => {
    if (authState.authenticated) loadOverview();
  }, [authState.authenticated, loadOverview]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoginLoading(true);
    setLoginError(null);
    try {
      const res = await api.post('/api/auth/login', { username, password });
      setPassword('');
      if (res.data?.token) setAdminSessionToken(res.data.token);
      setAuthState({ loading: false, configured: true, authenticated: true, user: res.data?.user || { username } });
      notify('Signed in to Admin Console.', 'success');
    } catch (err) {
      setLoginError(extractErrorMessage(err, 'Invalid credentials.'));
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await api.post('/api/auth/logout');
    } finally {
      clearAdminSessionToken();
      setAuthState((prev) => ({ ...prev, authenticated: false, user: null }));
      setOverview(null);
      notify('Signed out.', 'info');
    }
  };

  const moderateReport = async (id, status) => {
    try {
      await api.patch(`/api/admin/reports/${id}`, { status });
      notify(`Report #${id} marked ${status}.`, 'success');
      loadOverview();
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    }
  };

  const updateSos = async (id, status) => {
    try {
      await api.patch(`/api/admin/sos/${id}`, { status });
      notify(`SOS #${id} marked ${status}.`, 'success');
      loadOverview();
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    }
  };

  const handleUpload = async () => {
    if (!file) return;
    setUploading(true);
    setUploadError(null);
    setUploadResult(null);
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await api.post('/upload', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setUploadResult(res.data);
      setFile(null);
      notify('Dataset uploaded and validated.', 'success');
      loadOverview();
    } catch (err) {
      setUploadError(extractErrorMessage(err));
    } finally {
      setUploading(false);
    }
  };

  const generateDigest = async () => {
    setGeneratingDigest(true);
    try {
      const res = await api.post('/api/admin/digests/run');
      notify('Safety digest snapshot recorded.', 'success');
      if (res.data?.digest) {
        setDigests((prev) => [res.data.digest, ...prev]);
      }
      loadOverview();
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      setGeneratingDigest(false);
    }
  };

  const downloadTemplate = () => {
    const csv = 'Date of Occurrence,City,Crime Description,Case Closed\n01-15-2025 14:30,Delhi,THEFT,No\n01-16-2025 22:10,Mumbai,ASSAULT,Yes\n';
    downloadBlob(new Blob([csv], { type: 'text/csv' }), 'crimesafe_upload_template.csv');
  };

  if (authState.loading) {
    return <Skeleton className="h-80 w-full max-w-md mx-auto my-8" />;
  }

  if (!authState.authenticated) {
    return (
      <div className="max-w-md mx-auto py-8 space-y-6">
        <PageHeader
          title={t.adminTitle}
          description={t.adminDesc}
        />
        <Card padding="p-6" className="space-y-4">
          <div className="flex items-center gap-2.5 text-sm font-bold text-ink">
            <Lock className="w-4 h-4 text-accent" /> Restricted Operations Console
          </div>

          {!authState.configured && (
            <div className="p-3 rounded-md bg-risk-med-soft border border-risk-med/35 text-xs text-ink-secondary leading-relaxed">
              <strong className="text-ink">Admin auth is locked:</strong> No <code className="font-mono">ADMIN_PASSWORD</code> or <code className="font-mono">ADMIN_PASSWORD_HASH</code> is set in <code className="font-mono">backend/.env</code>. Set one on the server and restart to unlock login. No hardcoded default password exists in this build.
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-3">
            <div>
              <label htmlFor="admin-user" className="block text-xs font-semibold text-ink-secondary mb-1">{t.usernameLabel}</label>
              <input
                id="admin-user"
                type="text"
                autoComplete="username"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-md border border-line-strong bg-canvas text-ink"
              />
            </div>
            <div>
              <label htmlFor="admin-pass" className="block text-xs font-semibold text-ink-secondary mb-1">{t.passwordLabel}</label>
              <input
                id="admin-pass"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-md border border-line-strong bg-canvas text-ink"
              />
            </div>
            {loginError && <ErrorState title="Sign in failed" message={loginError} />}
            <Button type="submit" className="w-full" disabled={loginLoading || !authState.configured}>
              {loginLoading ? '…' : t.signIn}
            </Button>
          </form>
        </Card>
      </div>
    );
  }

  const counts = overview?.counts || {};
  return (
    <div className="space-y-6">
      <PageHeader
        title="Admin Operations Console"
        description={`Signed in as ${authState.user?.username || 'admin'} (${authState.user?.role || 'admin'}). Manage reports, SOS events, dataset uploads, and audit trails.`}
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={loadOverview} disabled={dataLoading}>
              <RefreshCw className={`w-3.5 h-3.5 ${dataLoading ? 'animate-spin' : ''}`} /> Refresh
            </Button>
            <Button variant="secondary" size="sm" onClick={handleLogout}>
              <LogOut className="w-3.5 h-3.5" /> {t.signOut}
            </Button>
          </>
        }
      />

      <div className="border border-line rounded-lg overflow-hidden shadow-plane bg-line grid grid-cols-2 lg:grid-cols-4 gap-px">
        <StatCell label="API Health" value={health?.status === 'healthy' ? 'Healthy' : '—'} tone="low" detail={`v${health?.version || '3.0'} · ${formatNumber(health?.indexed_records)} rows`} />
        <StatCell label="Pending Reports" value={formatNumber(counts.pending_reports ?? 0)} tone="med" detail={`${counts.total_reports ?? 0} total reports`} />
        <StatCell label="Active SOS Alerts" value={formatNumber(counts.active_sos ?? 0)} tone={counts.active_sos > 0 ? 'high' : 'default'} detail="From /api/sos" />
        <StatCell label="New reports in 7 days" value={counts.weekly?.[0] ?? '—'} detail={`${counts.weekly?.[1] ?? '—'} in the preceding week`} />
        <StatCell label="Verified reports" value={counts.verified ?? '—'} detail={`${counts.dismissed ?? '—'} dismissed`} />
        <StatCell label="Pending over 24 hours" value={counts.overdue ?? '—'} tone={counts.overdue ? 'med' : 'default'} detail="Moderation queue" />
        <StatCell label="Missing city" value={counts.missing_city ?? '—'} detail="Across all reports" />
        <StatCell label="Risk Lookups Logged" value={formatNumber(counts.total_predictions ?? 0)} detail={`${counts.uploads ?? 0} CSV uploads`} />
      </div>

      <ForecastValidation />

      {/* CSV Uploader */}
      <Card padding="p-5" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-ink">{t.uploadTitle}</h2>
            <p className="text-xs text-ink-secondary">Enforces UTF-8 CSV parsing, 10 MB cap, safe path containment, and audit logging.</p>
          </div>
          <Button variant="secondary" size="sm" onClick={downloadTemplate}>
            <Download className="w-3.5 h-3.5" /> Template CSV
          </Button>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <input
            type="file"
            accept=".csv"
            aria-label="Choose CSV dataset file"
            onChange={(e) => {
              const f = e.target.files?.[0] || null;
              if (f && !f.name.toLowerCase().endsWith('.csv')) {
                setUploadError('Only .csv files are permitted.');
                setFile(null);
              } else {
                setUploadError(null);
                setFile(f);
              }
            }}
            className="flex-1 text-xs text-ink file:mr-3 file:py-2 file:px-3 file:rounded-md file:border file:border-line-strong file:bg-canvas file:text-xs file:font-semibold file:text-ink"
          />
          <Button onClick={handleUpload} disabled={!file || uploading}>
            <Upload className="w-3.5 h-3.5" />
            {uploading ? 'Validating...' : 'Upload CSV'}
          </Button>
        </div>

        {uploadError && <ErrorState title="Upload rejected" message={uploadError} />}
        {uploadResult && (
          <div className="p-3 rounded-md bg-risk-low-soft border border-risk-low/30 text-xs text-ink">
            <strong>{uploadResult.message}</strong> · Saved as <code className="font-mono">{uploadResult.filename}</code> · {uploadResult.cities_detected} cities · {uploadResult.columns?.length} columns.
          </div>
        )}
      </Card>

      {/* Moderation Queue & SOS */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <Card padding="p-5" className="space-y-3">
          <h2 className="text-sm font-bold text-ink">{t.reportsQueueTitle}</h2>
          {(overview?.reports || []).length === 0 ? (
            <EmptyState title="No reports to review" description="Reports submitted from /emergency appear here." />
          ) : (
            <div className="overflow-x-auto border border-line rounded-md max-h-80 overflow-y-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-subtle text-ink-secondary sticky top-0 border-b border-line">
                  <tr>
                    <th className="py-2 px-2.5">Report</th>
                    <th className="py-2 px-2.5">Status</th>
                    <th className="py-2 px-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {overview.reports.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2 px-2.5 space-y-1">
                        <p className="font-semibold text-ink">#{r.id} {r.incident_type} · {r.severity}</p>
                        <p className="text-[11px] text-ink-muted truncate max-w-[240px]">{r.description || r.city || '—'}</p>
                        <div className="flex flex-wrap gap-1">
                          {r.possible_duplicate_of?.length > 0 && (
                            <Badge tone="med">Dup? #{r.possible_duplicate_of.join(', #')}</Badge>
                          )}
                          {r.triage_suggestion && r.status === 'PENDING' && (
                            <span className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-subtle text-ink-secondary">
                              Rule: {r.triage_suggestion.suggested_type} · {r.triage_suggestion.suggested_severity}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2 px-2.5">
                        <Badge tone={r.status === 'VERIFIED' ? 'low' : r.status === 'DISMISSED' ? 'neutral' : 'med'}>{r.status}</Badge>
                      </td>
                      <td className="py-2 px-2.5 text-right whitespace-nowrap space-x-1">
                        <button type="button" onClick={() => moderateReport(r.id, 'VERIFIED')} aria-label={`Verify report ${r.id}`} className="p-1 rounded hover:bg-risk-low-soft text-risk-low">
                          <CheckCircle2 className="w-4 h-4" />
                        </button>
                        <button type="button" onClick={() => moderateReport(r.id, 'DISMISSED')} aria-label={`Dismiss report ${r.id}`} className="p-1 rounded hover:bg-subtle text-ink-muted">
                          <XCircle className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card padding="p-5" className="space-y-3">
          <h2 className="text-sm font-bold text-ink">{t.sosTrackerTitle}</h2>
          {(overview?.sos_alerts || []).length === 0 ? (
            <EmptyState title="No SOS events logged" description="SOS beacons activated from /emergency appear here." />
          ) : (
            <div className="overflow-x-auto border border-line rounded-md max-h-80 overflow-y-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-subtle text-ink-secondary sticky top-0 border-b border-line">
                  <tr>
                    <th className="py-2 px-2.5">Event</th>
                    <th className="py-2 px-2.5">Status</th>
                    <th className="py-2 px-2.5 text-right">Update</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {overview.sos_alerts.map((s) => (
                    <tr key={s.id}>
                      <td className="py-2 px-2.5">
                        <p className="font-semibold text-ink">#{s.id} {s.nearest_station_name || 'Unknown Precinct'}</p>
                        <p className="text-[11px] font-mono text-ink-muted">{s.latitude.toFixed(4)}, {s.longitude.toFixed(4)} · {formatTimestamp(s.timestamp)}</p>
                      </td>
                      <td className="py-2 px-2.5">
                        <Badge tone={s.status === 'ACTIVE' ? 'high' : s.status === 'RESOLVED' ? 'low' : 'med'}>{s.status}</Badge>
                      </td>
                      <td className="py-2 px-2.5 text-right whitespace-nowrap space-x-1">
                        {s.status === 'ACTIVE' && (
                          <Button variant="secondary" size="sm" onClick={() => updateSos(s.id, 'ACKNOWLEDGED')}>Ack</Button>
                        )}
                        {s.status !== 'RESOLVED' && (
                          <Button variant="primary" size="sm" onClick={() => updateSos(s.id, 'RESOLVED')}>Resolve</Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      {/* Audit Log + Model Metadata */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <Card padding="p-5" className="xl:col-span-2 space-y-3">
          <h2 className="text-sm font-bold text-ink">{t.auditLogTitle}</h2>
          <div className="overflow-x-auto border border-line rounded-md max-h-64 overflow-y-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-subtle text-ink-secondary sticky top-0 border-b border-line">
                <tr>
                  <th className="py-2 px-2.5">Action</th>
                  <th className="py-2 px-2.5">Actor</th>
                  <th className="py-2 px-2.5">Details</th>
                  <th className="py-2 px-2.5 text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line font-mono tabular-nums">
                {(overview?.audit_logs || []).map((a) => (
                  <tr key={a.id}>
                    <td className="py-1.5 px-2.5 font-semibold text-ink">{a.action}</td>
                    <td className="py-1.5 px-2.5 text-ink-secondary">{a.actor}</td>
                    <td className="py-1.5 px-2.5 text-ink-muted truncate max-w-[260px]">{a.details}</td>
                    <td className="py-1.5 px-2.5 text-right text-ink-muted whitespace-nowrap">{formatTimestamp(a.timestamp)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card padding="p-5" className="space-y-2.5 text-xs">
          <div className="flex items-center gap-2 font-bold text-ink text-sm">
            <ShieldCheck className="w-4 h-4 text-risk-low" /> {t.adminModelGov}
          </div>
          <p className="text-ink-secondary"><strong>Active model:</strong> {modelInfo?.model_name || '—'}</p>
          <p className="text-ink-secondary"><strong>Features:</strong> {modelInfo?.feature_count ?? 0} pre-crime inputs</p>
          <p className="text-ink-secondary"><strong>Trained:</strong> {formatTimestamp(modelInfo?.training_timestamp)}</p>
          <p className="text-ink-muted leading-relaxed pt-2 border-t border-line">{modelInfo?.leakage_prevention}</p>
        </Card>
      </div>

      {/* Weekly Safety Digests Snapshot Control */}
      <Card padding="p-5" className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-ink">{t.digestsTitle}</h2>
            <p className="text-xs text-ink-secondary">
              Scheduled Mondays at 03:00 UTC via Neon Function Trigger (0 3 * * 1), or trigger a live Postgres snapshot below.
            </p>
          </div>
          <Button variant="primary" size="sm" onClick={generateDigest} disabled={generatingDigest}>
            <RefreshCw className={`w-3.5 h-3.5 ${generatingDigest ? 'animate-spin' : ''}`} />
            {generatingDigest ? t.generatingDigest : t.generateDigestBtn}
          </Button>
        </div>
        {digests.length === 0 ? (
          <p className="text-xs text-ink-muted">{t.digestEmpty}</p>
        ) : (
          <div className="overflow-x-auto border border-line rounded-md">
            <table className="w-full text-xs text-left">
              <thead className="bg-subtle text-ink-secondary border-b border-line">
                <tr>
                  <th className="py-2 px-2.5">Snapshot Time</th>
                  <th className="py-2 px-2.5">Trigger</th>
                  <th className="py-2 px-2.5 text-right">Reports</th>
                  <th className="py-2 px-2.5 text-right">Pending</th>
                  <th className="py-2 px-2.5 text-right">Verified</th>
                  <th className="py-2 px-2.5 text-right">Active SOS</th>
                  <th className="py-2 px-2.5 text-right">Lookups</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line font-mono tabular-nums">
                {digests.slice(0, 6).map((d) => (
                  <tr key={d.id}>
                    <td className="py-1.5 px-2.5 whitespace-nowrap text-ink">{formatTimestamp(d.scheduled_at)}</td>
                    <td className="py-1.5 px-2.5 text-ink-secondary">{d.summary?.trigger_name || d.invocation_id}</td>
                    <td className="py-1.5 px-2.5 text-right">{d.total_reports}</td>
                    <td className="py-1.5 px-2.5 text-right">{d.pending_reports}</td>
                    <td className="py-1.5 px-2.5 text-right">{d.verified_reports}</td>
                    <td className="py-1.5 px-2.5 text-right">{d.active_sos}</td>
                    <td className="py-1.5 px-2.5 text-right">{d.predictions_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
