import React, { useEffect, useState } from 'react';
import { LogIn, LogOut } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { getNeonAuthClient } from '../lib/neon';
import { Button } from './ui';

export function useSessionUser() {
  const [sessionUser, setSessionUser] = useState(null);
  useEffect(() => {
    const auth = getNeonAuthClient();
    if (!auth) return;
    let active = true;
    auth
      .getSession()
      .then((res) => {
        if (active && res?.data?.user) setSessionUser(res.data.user);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  return [sessionUser, setSessionUser];
}

export default function AccountPanel({ user, onUser }) {
  const { t } = useLanguage();
  const [authMode, setAuthMode] = useState('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authMsg, setAuthMsg] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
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
      } else if (data?.user?.id && (await auth.getSession())?.data?.user?.id === data.user.id) {
        onUser(data.user);
        setPassword('');
        setAuthMsg(authMode === 'signup' ? 'Account created and signed in.' : 'Signed in.');
      } else if (authMode === 'signup') {
        setPassword('');
        setAuthMsg('Check your email to verify your account, then sign in.');
      } else {
        setAuthMsg('No active session. Please try signing in again.');
      }
    } catch (err) {
      setAuthMsg('Unable to reach the account service. Please try again.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    const auth = getNeonAuthClient();
    if (!auth) return;
    const result = await auth.signOut().catch(() => ({ error: true }));
    if (result?.error) return setAuthMsg('Sign out failed. Please try again.');
    onUser(null);
    setAuthMsg('Signed out.');
  };

  return (
    <div className="space-y-2.5">
      <h3 className="text-sm font-bold text-ink">Your account</h3>
      {user ? (
        <div className="flex items-center justify-between gap-2 p-3 rounded-md bg-canvas border border-line text-xs">
          <span className="font-mono text-ink truncate">{user.email || user.id}</span>
          <Button variant="secondary" size="sm" onClick={handleSignOut}>
            <LogOut className="w-3.5 h-3.5" /> Sign out
          </Button>
        </div>
      ) : (
        <form onSubmit={handleAuthSubmit} className="space-y-2">
          <div className="flex gap-2 text-sm font-semibold">
            <button
              type="button"
              onClick={() => { setAuthMode('signin'); setAuthMsg(''); }}
              className={`px-2 py-2 rounded ${authMode === 'signin' ? 'bg-accent-soft text-accent' : 'text-ink-muted hover:text-ink'}`}
            >
              {t.signIn}
            </button>
            <button
              type="button"
              onClick={() => { setAuthMode('signup'); setAuthMsg(''); }}
              className={`px-2 py-2 rounded ${authMode === 'signup' ? 'bg-accent-soft text-accent' : 'text-ink-muted hover:text-ink'}`}
            >
              {t.createAccount}
            </button>
          </div>
          {authMode === 'signup' && (
            <div>
              <label htmlFor="neon-name" className="block text-sm font-semibold text-ink-secondary mb-1">Name</label>
              <input
                id="neon-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-2.5 py-2 text-base rounded-md border border-line-strong bg-canvas text-ink"
              />
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label htmlFor="neon-email" className="block text-sm font-semibold text-ink-secondary mb-1">Email</label>
              <input
                id="neon-email"
                type="email" autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-2.5 py-2 text-base rounded-md border border-line-strong bg-canvas text-ink"
              />
            </div>
            <div>
              <label htmlFor="neon-password" className="block text-sm font-semibold text-ink-secondary mb-1">Password</label>
              <input
                id="neon-password"
                type="password"
                autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'}
                required
                minLength={authMode === 'signup' ? 8 : undefined}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-2.5 py-2 text-base rounded-md border border-line-strong bg-canvas text-ink"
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
      {authMsg && <p role="status" className="text-sm text-ink-secondary">{authMsg}</p>}
    </div>
  );
}
