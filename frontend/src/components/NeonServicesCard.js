import React, { useEffect, useState } from 'react';
import { Bookmark, Clock, Database, LogIn, LogOut, Sparkles, Trash2 } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import {
  addWatchlistItem,
  deleteWatchlistItem,
  fetchNeonAiStatus,
  fetchNeonHealth,
  fetchSafetyDigests,
  fetchWatchlist,
  getNeonAuthClient,
  isNeonAuthEnabled,
  isNeonFunctionEnabled,
  isNeonRealtimeEnabled,
  requestNeonAiBrief,
} from '../lib/neon';
import { Badge, Button, Card } from './ui';

export default function NeonServicesCard() {
  const { t } = useLanguage();
  const [health, setHealth] = useState(null);
  const [aiStatus, setAiStatus] = useState(null);
  const [sessionUser, setSessionUser] = useState(null);
  const [authMode, setAuthMode] = useState('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authMsg, setAuthMsg] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [city, setCity] = useState('Dehradun');
  const [briefMsg, setBriefMsg] = useState('');
  const [briefError, setBriefError] = useState(null);
  const [briefBusy, setBriefBusy] = useState(false);
  const [watchlist, setWatchlist] = useState([]);
  const [watchLabel, setWatchLabel] = useState('');
  const [watchMsg, setWatchMsg] = useState('');
  const [digests, setDigests] = useState([]);

  useEffect(() => {
    if (!isNeonFunctionEnabled) return;
    fetchNeonHealth().then(setHealth).catch(() => setHealth({ status: 'unreachable' }));
    fetchNeonAiStatus().then(setAiStatus).catch(() => setAiStatus({ reachable: false }));
    fetchSafetyDigests(4)
      .then((res) => {
        if (res?.success && Array.isArray(res.digests)) setDigests(res.digests);
      })
      .catch(() => {});
  }, []);

  const loadWatchlist = async () => {
    const auth = getNeonAuthClient();
    if (!auth) return;
    try {
      const tokRes = await auth.token();
      if (!tokRes?.data?.token) return;
      const res = await fetchWatchlist(tokRes.data.token);
      if (res?.success && Array.isArray(res.items)) setWatchlist(res.items);
    } catch {
      // ignore cleanly
    }
  };

  useEffect(() => {
    if (sessionUser) loadWatchlist();
    else setWatchlist([]);
  }, [sessionUser]);

  const handleAddWatch = async (e) => {
    e.preventDefault();
    const label = watchLabel.trim();
    if (!label) return;
    setWatchMsg('');
    try {
      const auth = getNeonAuthClient();
      const tokRes = await auth.token();
      if (!tokRes?.data?.token) return;
      await addWatchlistItem({ label, city: label }, tokRes.data.token);
      setWatchLabel('');
      loadWatchlist();
    } catch (err) {
      setWatchMsg(err?.message || 'Could not save location.');
    }
  };

  const handleDeleteWatch = async (id) => {
    try {
      const auth = getNeonAuthClient();
      const tokRes = await auth.token();
      if (!tokRes?.data?.token) return;
      await deleteWatchlistItem(id, tokRes.data.token);
      setWatchlist((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setWatchMsg(err?.message || 'Could not remove item.');
    }
  };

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

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    const auth = getNeonAuthClient();
    if (!auth) return;
    setAuthBusy(true);
    setAuthMsg('');
    try {
      const res =
        authMode === 'signup'
          ? await auth.signUp.email({ name: name.trim() || email.split('@')[0], email, password })
          : await auth.signIn.email({ email, password });
      const { data, error } = res || {};
      if (error) {
        setAuthMsg(error.message || (authMode === 'signup' ? 'Sign-up failed.' : 'Sign-in failed.'));
      } else if (data?.user) {
        setSessionUser(data.user);
        setPassword('');
        setAuthMsg(authMode === 'signup' ? 'Account created and signed in.' : 'Signed in with Neon Auth.');
      } else if (authMode === 'signup') {
        setAuthMsg('Check your email to verify your account, then sign in.');
      }
    } catch (err) {
      const msg = err?.message || 'Unable to reach Neon Auth.';
      setAuthMsg(
        /failed to fetch|network/i.test(msg)
          ? 'Could not reach Neon Auth (*.aws.neon.tech). Enable Secure DNS (1.1.1.1) in browser settings or switch networks.'
          : msg
      );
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
          <Database className="w-5 h-5 text-accent" /> {t.neonTitle}
        </h2>
        <div className="flex flex-wrap gap-1.5">
          <Badge
            tone={
              health?.status === 'healthy'
                ? 'low'
                : health?.status === 'unreachable'
                ? 'high'
                : 'neutral'
            }
          >
            {health?.pg_version
              ? health.pg_version
              : health?.status === 'unreachable'
              ? 'Postgres unreachable'
              : 'Postgres checking…'}
          </Badge>
          <Badge tone={isNeonRealtimeEnabled ? 'low' : 'neutral'}>
            Realtime {isNeonRealtimeEnabled ? 'configured' : 'off'}
          </Badge>
          <Badge tone={isNeonAuthEnabled ? 'accent' : 'neutral'}>
            Auth {isNeonAuthEnabled ? 'ready' : 'off'}
          </Badge>
          <Badge
            tone={
              aiStatus?.enabled_models > 0
                ? 'low'
                : aiStatus?.unavailable_reason === 'paid_plan_required'
                ? 'med'
                : aiStatus?.reachable === false
                ? 'high'
                : 'neutral'
            }
          >
            {aiStatus?.enabled_models > 0
              ? `AI Gateway ${aiStatus.enabled_models} models`
              : aiStatus?.unavailable_reason === 'paid_plan_required'
              ? 'AI Gateway credits required'
              : aiStatus?.reachable === false
              ? 'AI Gateway unreachable'
              : 'AI Gateway checking…'}
          </Badge>
        </div>
      </div>

      <p className="text-xs text-ink-secondary leading-relaxed">
        Admin access remains on the backend scrypt session system. Neon Auth optionally authenticates citizen sessions for the branch-scoped AI Safety Brief endpoint.
        {health?.table_count ? ` Connected database hosts ${health.table_count} tables on branch ${health.branch || 'production'}.` : ''}
      </p>

      {health?.status === 'unreachable' && (
        <div role="alert" className="p-3 rounded-md bg-risk-high-soft border border-risk-high/35 text-xs text-ink-secondary">
          Could not reach Neon Function endpoints (<code className="font-mono text-ink">*.aws.neon.tech</code>) from this browser network. If your ISP/router DNS blocks Neon hostnames, enable <strong className="text-ink">Secure DNS (Cloudflare 1.1.1.1 or Google 8.8.8.8)</strong> in browser settings and reload.
        </div>
      )}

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
              <form onSubmit={handleAuthSubmit} className="space-y-2">
                <div className="flex gap-2 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => { setAuthMode('signin'); setAuthMsg(''); }}
                    className={`px-2 py-0.5 rounded ${authMode === 'signin' ? 'bg-accent-soft text-accent' : 'text-ink-muted hover:text-ink'}`}
                  >
                    {t.signIn}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setAuthMode('signup'); setAuthMsg(''); }}
                    className={`px-2 py-0.5 rounded ${authMode === 'signup' ? 'bg-accent-soft text-accent' : 'text-ink-muted hover:text-ink'}`}
                  >
                    {t.createAccount}
                  </button>
                </div>
                {authMode === 'signup' && (
                  <div>
                    <label htmlFor="neon-name" className="block text-[11px] font-semibold text-ink-secondary mb-1">Name</label>
                    <input
                      id="neon-name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs rounded-md border border-line-strong bg-canvas text-ink"
                    />
                  </div>
                )}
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
                      minLength={authMode === 'signup' ? 8 : undefined}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs rounded-md border border-line-strong bg-canvas text-ink"
                    />
                  </div>
                </div>
                <Button type="submit" variant="secondary" size="sm" disabled={authBusy}>
                  <LogIn className="w-3.5 h-3.5" />{' '}
                  {authBusy
                    ? authMode === 'signup'
                      ? 'Creating...'
                      : 'Signing in...'
                    : authMode === 'signup'
                    ? 'Create account'
                    : 'Sign in'}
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

      {sessionUser && (
        <div className="pt-3 border-t border-line space-y-2.5">
          <h3 className="text-sm font-bold text-ink inline-flex items-center gap-1.5">
            <Bookmark className="w-4 h-4 text-accent" /> {t.watchlistTitle}
          </h3>
          <form onSubmit={handleAddWatch} className="flex gap-2">
            <input
              type="text"
              value={watchLabel}
              maxLength={140}
              onChange={(e) => setWatchLabel(e.target.value)}
              placeholder="Add district or city (e.g., Dehradun)"
              aria-label="Add watched district or city"
              className="flex-1 px-2.5 py-1.5 text-xs rounded-md border border-line-strong bg-canvas text-ink"
            />
            <Button type="submit" variant="secondary" size="sm">Save</Button>
          </form>
          {watchMsg && <p className="text-[11px] text-risk-high">{watchMsg}</p>}
          {watchlist.length === 0 ? (
            <p className="text-[11px] text-ink-muted">No watched locations yet. Save one here or from any district dossier on NCRB District ML.</p>
          ) : (
            <ul className="divide-y divide-line border border-line rounded-md text-xs">
              {watchlist.map((item) => (
                <li key={item.id} className="px-3 py-2 flex items-center justify-between gap-2">
                  <span className="font-medium text-ink truncate">{item.label}</span>
                  <button
                    type="button"
                    onClick={() => handleDeleteWatch(item.id)}
                    aria-label={`Remove ${item.label}`}
                    className="p-1 text-ink-muted hover:text-risk-high"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {isNeonFunctionEnabled && (
        <div className="pt-3 border-t border-line space-y-1.5 text-xs">
          <h3 className="text-sm font-bold text-ink inline-flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-accent" /> {t.digestsTitle}
          </h3>
          {digests.length === 0 ? (
            <p className="text-[11px] text-ink-muted">
              Scheduled Mondays at 03:00 UTC via Neon Function Trigger (<code className="font-mono">0 3 * * 1</code>). No digest snapshots recorded yet.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {digests.map((d) => (
                <div key={d.id} className="p-2.5 rounded-md bg-canvas border border-line font-mono text-[11px] text-ink-secondary">
                  <span className="text-ink font-semibold block">{String(d.scheduled_at).slice(0, 10)}</span>
                  Reports: {d.total_reports} ({d.verified_reports} ver., {d.pending_reports} pend.) · SOS: {d.active_sos}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
