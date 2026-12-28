import React, { useEffect, useState } from 'react';
import { Database, LogIn, LogOut, Sparkles } from 'lucide-react';
import {
  fetchNeonAiStatus,
  fetchNeonHealth,
  getNeonAuthClient,
  isNeonAuthEnabled,
  isNeonFunctionEnabled,
  isNeonRealtimeEnabled,
  requestNeonAiBrief,
} from '../lib/neon';
import { Badge, Button, Card } from './ui';

export default function NeonServicesCard() {
  const [health, setHealth] = useState(null);
  const [aiStatus, setAiStatus] = useState(null);
  const [sessionUser, setSessionUser] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authMsg, setAuthMsg] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [city, setCity] = useState('Dehradun');
  const [briefMsg, setBriefMsg] = useState('');
  const [briefError, setBriefError] = useState(null);
  const [briefBusy, setBriefBusy] = useState(false);

  useEffect(() => {
    if (!isNeonFunctionEnabled) return;
    fetchNeonHealth().then(setHealth).catch(() => setHealth({ status: 'unreachable' }));
    fetchNeonAiStatus().then(setAiStatus).catch(() => setAiStatus({ reachable: false }));
  }, []);

  useEffect(() => {
    const auth = getNeonAuthClient();
    if (!auth) return;
    auth
      .getSession()
      .then((res) => {
        if (res?.data?.user) setSessionUser(res.data.user);
      })
      .catch(() => {});
  }, []);

  const handleSignIn = async (e) => {
    e.preventDefault();
    const auth = getNeonAuthClient();
    if (!auth) return;
    setAuthBusy(true);
    setAuthMsg('');
    try {
      const { data, error } = await auth.signIn.email({ email, password });
      if (error) {
        setAuthMsg(error.message || 'Sign-in failed.');
      } else if (data?.user) {
        setSessionUser(data.user);
        setPassword('');
        setAuthMsg('Signed in with Neon Auth.');
      }
    } catch (err) {
      setAuthMsg(err?.message || 'Unable to reach Neon Auth.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    const auth = getNeonAuthClient();
    if (!auth) return;
    await auth.signOut().catch(() => {});
    setSessionUser(null);
    setBriefMsg('');
    setAuthMsg('Signed out.');
  };

  const handleRequestBrief = async () => {
    const auth = getNeonAuthClient();
    if (!auth) return;
    setBriefBusy(true);
    setBriefError(null);
    setBriefMsg('');
    try {
      const tokenRes = await auth.token();
      const token = tokenRes?.data?.token;
      if (!token) {
        setBriefError({ error: 'Sign in with Neon Auth first to issue a Bearer token.' });
        return;
      }
      const result = await requestNeonAiBrief({
        city,
        focus: 'evening commute and emergency readiness',
        token,
      });
      if (result.ok) {
        setBriefMsg(result.data?.brief || 'Brief received.');
      } else {
        setBriefError(result.data || { error: `Request failed (${result.status}).` });
      }
    } catch (err) {
      setBriefError({ error: err?.message || 'Unable to contact AI Gateway.' });
    } finally {
      setBriefBusy(false);
    }
  };

  if (!isNeonFunctionEnabled && !isNeonAuthEnabled && !isNeonRealtimeEnabled) {
    return null;
  }

  return (
    <Card padding="p-6" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-ink inline-flex items-center gap-2">
          <Database className="w-5 h-5 text-accent" /> Neon Cloud Platform
        </h2>
        <div className="flex flex-wrap gap-1.5">
          <Badge tone={health?.status === 'healthy' ? 'low' : 'neutral'}>
            {health?.pg_version ? health.pg_version : 'Postgres'}
          </Badge>
          <Badge tone={isNeonRealtimeEnabled ? 'low' : 'neutral'}>
            Realtime {isNeonRealtimeEnabled ? 'configured' : 'off'}
          </Badge>
          <Badge tone={isNeonAuthEnabled ? 'accent' : 'neutral'}>
            Auth {isNeonAuthEnabled ? 'ready' : 'off'}
          </Badge>
          <Badge tone={aiStatus?.enabled_models > 0 ? 'low' : 'med'}>
            AI Gateway {aiStatus?.enabled_models > 0 ? `${aiStatus.enabled_models} models` : 'credits required'}
          </Badge>
        </div>
      </div>

      <p className="text-xs text-ink-secondary leading-relaxed">
        Admin access remains on the backend scrypt session system. Neon Auth optionally authenticates citizen sessions for the branch-scoped AI Safety Brief endpoint.
        {health?.table_count ? ` Connected database hosts ${health.table_count} tables on branch ${health.branch || 'production'}.` : ''}
      </p>

      {aiStatus && aiStatus.enabled_models === 0 && aiStatus.unavailable_reason === 'paid_plan_required' && (
        <div role="status" className="p-3 rounded-md bg-risk-med-soft border border-risk-med/30 text-xs text-ink-secondary">
          AI Gateway lists <span className="font-mono font-semibold text-ink">{aiStatus.total_models}</span> models, but none are enabled on this Free organization until a payment card and prepaid credits are added in{' '}
          {aiStatus.recovery_url ? (
            <a href={aiStatus.recovery_url} target="_blank" rel="noreferrer" className="font-semibold text-accent underline">
              Neon Billing
            </a>
          ) : (
            'Neon Billing'
          )}
          .
        </div>
      )}

      {isNeonAuthEnabled && (
        <div className="pt-3 border-t border-line grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2.5">
            <h3 className="text-sm font-bold text-ink">Citizen Account (Neon Auth)</h3>
            {sessionUser ? (
              <div className="flex items-center justify-between gap-2 p-3 rounded-md bg-canvas border border-line text-xs">
                <span className="font-mono text-ink truncate">{sessionUser.email || sessionUser.id}</span>
                <Button variant="secondary" size="sm" onClick={handleSignOut}>
                  <LogOut className="w-3.5 h-3.5" /> Sign out
                </Button>
              </div>
            ) : (
              <form onSubmit={handleSignIn} className="space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="neon-email" className="block text-[11px] font-semibold text-ink-secondary mb-1">Email</label>
                    <input
                      id="neon-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs rounded-md border border-line-strong bg-canvas text-ink"
                    />
                  </div>
                  <div>
                    <label htmlFor="neon-password" className="block text-[11px] font-semibold text-ink-secondary mb-1">Password</label>
                    <input
                      id="neon-password"
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs rounded-md border border-line-strong bg-canvas text-ink"
                    />
                  </div>
                </div>
                <Button type="submit" variant="secondary" size="sm" disabled={authBusy}>
                  <LogIn className="w-3.5 h-3.5" /> {authBusy ? 'Signing in...' : 'Sign in'}
                </Button>
              </form>
            )}
            {authMsg && <p className="text-[11px] text-ink-secondary">{authMsg}</p>}
          </div>

          <div className="space-y-2.5">
            <h3 className="text-sm font-bold text-ink">AI Safety Brief (Authenticated)</h3>
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label htmlFor="neon-ai-city" className="block text-[11px] font-semibold text-ink-secondary mb-1">City</label>
                <input
                  id="neon-ai-city"
                  type="text"
                  maxLength={80}
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs rounded-md border border-line-strong bg-canvas text-ink"
                />
              </div>
              <Button size="sm" onClick={handleRequestBrief} disabled={briefBusy || !sessionUser}>
                <Sparkles className="w-3.5 h-3.5" /> {briefBusy ? 'Loading...' : 'Generate'}
              </Button>
            </div>
            {briefError && (
              <p role="alert" className="text-[11px] text-risk-high">
                {briefError.error}
              </p>
            )}
            {briefMsg && (
              <p className="text-xs text-ink-secondary p-2.5 rounded-md bg-canvas border border-line whitespace-pre-wrap">
                {briefMsg}
              </p>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
