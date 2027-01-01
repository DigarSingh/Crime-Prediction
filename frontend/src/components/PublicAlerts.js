import React, { useCallback, useEffect, useState } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Bell } from 'lucide-react';
import { enableAlerts } from '../lib/journeyDevice';

const push = registerPlugin('PublicAlerts');

export default function PublicAlerts() {
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    try { setStatus(await push.status()); }
    catch { setStatus(null); }
  }, []);

  useEffect(() => {
    if (!Capacitor.isPluginAvailable('PublicAlerts')) return undefined;
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [refresh]);

  if (!status?.configured) return null;
  const subscribed = status.state === 'on';
  const pending = status.state === 'enabling' || status.state === 'disabling';

  async function change(enabled) {
    setBusy(true);
    setError('');
    let timer;
    let timedOut = false;
    try {
      if (enabled && !(await enableAlerts())) {
        setError('Allow notifications in Android settings to receive updates.');
        return;
      }
      const operation = push.setEnabled({ enabled });
      operation.then(() => {
        if (timedOut) {
          setError('');
          refresh();
        }
      }, () => {});
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => {
          timedOut = true;
          reject(new Error('Pending'));
        }, 15000);
      });
      setStatus(await Promise.race([operation, timeout]));
    } catch {
      setError('Change unconfirmed. Check your connection and retry.');
    } finally {
      clearTimeout(timer);
      await refresh();
      setBusy(false);
    }
  }

  return (
    <section className="mt-3 px-3 pt-2 border-t border-white/10 text-xs" aria-label="Public alerts">
      <div className="flex items-center justify-between gap-2">
        <strong className="inline-flex items-center gap-2"><Bell size={16} /> Public alerts</strong>
        <button type="button" disabled={busy} onClick={() => change(!subscribed && !pending)}
          className="min-h-11 px-2 font-bold text-teal-300 disabled:opacity-60">
          {busy ? 'Updating…' : pending ? 'Turn off' : subscribed ? 'Disable' : 'Enable'}
        </button>
      </div>
      <p className="text-[#bdcdd6] leading-relaxed">
        {subscribed ? 'Subscribed to public CrimeSafe updates.' :
          'Get public updates via Firebase. No location or contacts are shared.'}
      </p>
      <p role="status" className="text-amber-200">
        {error || (pending ? 'Subscription change pending.' :
          subscribed && !status.allowed ? 'Android notifications are blocked.' : '')}
      </p>
    </section>
  );
}
