import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, Route, Trash2 } from 'lucide-react';
import AccountPanel, { useSessionUser } from './AccountPanel';
import { Button, Card, PageHeader } from './ui';
import { accountPlaces, changeLocalPlaces, destination, localPlaces, temporaryPlaces } from '../lib/savedPlaces';
import {
  addWatchlistItem, deleteWatchlistItem, fetchWatchlist, getNeonAuthClient,
  isNeonAuthEnabled, isNeonFunctionEnabled,
} from '../lib/neon';

const localLabel = temporaryPlaces ? 'This tab' : 'This device';
const input = 'w-full min-h-11 rounded-lg border border-line-strong bg-canvas text-sm px-2';

async function tokenFor(user) {
  const auth = getNeonAuthClient();
  const session = await auth.getSession();
  if (!user?.id || session?.data?.user?.id !== user.id) throw Error();
  const token = (await auth.token())?.data?.token;
  if (!token) throw Error();
  return token;
}

function usePlaces(user) {
  const [device, setDevice] = useState([]);
  const [cloud, setCloud] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const signedIn = user && isNeonFunctionEnabled;
  const synced = signedIn && cloud?.owner === user.id ? cloud.items : [];
  const places = [...device, ...synced];

  useEffect(() => {
    try { setDevice(localPlaces()); }
    catch { setMessage('Unable to read places on this device.'); }
  }, []);

  useEffect(() => {
    let active = true;
    setCloud(null);
    if (signedIn) {
      tokenFor(user).then(fetchWatchlist).then(result => {
        if (!result.success) throw Error();
        if (active) setCloud({ owner: user.id, items: accountPlaces(result.items) });
      }).catch(() => { if (active) setMessage('Account places unavailable. Try signing in again.'); });
    }
    return () => { active = false; };
  }, [user, signedIn]);

  async function change(point, remove, account) {
    setMessage('');
    setBusy(true);
    try {
      if (account) {
        const token = await tokenFor(user);
        if (remove) {
          await deleteWatchlistItem(remove.accountId, token);
          setCloud({ owner: user.id, items: synced.filter(p => p.id !== remove.id) });
        } else {
          const result = await addWatchlistItem({ label: point.label, latitude: point.lat, longitude: point.lng }, token);
          const added = accountPlaces([result.item]);
          if (!added.length) throw Error();
          setCloud({ owner: user.id, items: [...added, ...synced] });
        }
      } else setDevice(changeLocalPlaces(point, remove?.id));
      setMessage(remove ? 'Place removed.' : account ? 'Saved to your account.' :
        temporaryPlaces ? 'Saved for this tab until reload.' : 'Saved on this device.');
      return true;
    } catch {
      setMessage(account ? 'Could not update account places. Check your sign-in.' : 'Unable to update device storage.');
      return false;
    } finally { setBusy(false); }
  }

  return { places, busy, message, change, canSync: signedIn && cloud?.owner === user.id };
}

export function SavedDestinations({ point, onSelect }) {
  const [user] = useSessionUser();
  const { places, busy, message, change, canSync } = usePlaces(user);
  const [label, setLabel] = useState('');
  const [account, setAccount] = useState(false);
  useEffect(() => { setLabel(point?.label?.slice(0, 140) || ''); setAccount(false); }, [point]);
  const selected = destination(label, point?.lat, point?.lng);

  return <details className="text-sm">
    <summary className="cursor-pointer text-accent font-semibold py-2">
      Saved places{places.length ? ' (' + places.length + ')' : ''}
    </summary>
    <div className="space-y-3 pt-1">
      {places.length > 0 && <select className={input} value="" aria-label="Choose saved destination"
        onChange={e => {
          const match = places.find(p => p.id === e.target.value);
          if (match) onSelect(destination(match.label, match.lat, match.lng));
        }}>
        <option value="" disabled>Choose saved destination</option>
        {places.map(p => <option key={p.id} value={p.id}>{p.label} · {p.accountId ? 'Account' : localLabel}</option>)}
      </select>}
      {point && <>
        <label className="block">Destination name
          <input className={input} value={label} maxLength={140} onChange={e => setLabel(e.target.value)} />
        </label>
        {canSync && <label className="flex gap-2 items-center">
          <input type="checkbox" checked={account} onChange={e => setAccount(e.target.checked)} />
          Save name and coordinates to my account
        </label>}
        {!user && isNeonAuthEnabled && <Link className="block text-accent" to="/account">Sign in to access account places</Link>}
        <Button variant="secondary" disabled={!selected || busy} onClick={() => change(selected, null, account && canSync)}>
          <Bookmark size={16} /> Save destination
        </Button>
      </>}
      {message && <p role="status">{message}</p>}
      <Link className="block text-accent font-semibold" to="/account">Manage places</Link>
    </div>
  </details>;
}

export default function AccountPlaces() {
  const [user, setUser] = useSessionUser();
  const { places, busy, message, change } = usePlaces(user);
  return <div className="max-w-xl mx-auto space-y-4">
    <PageHeader title="Account & places" description="Keep your usual destinations handy for your next journey." />
    <Card padding="p-4" className="space-y-3">
      <h2 className="font-bold">Saved places</h2>
      <p className="text-sm text-ink-secondary">{temporaryPlaces
        ? 'Places stay in this tab until you reload or close it.'
        : 'Device saves remain on this device, including after sign-out.'}</p>
      {places.map(({ id, label, lat, lng, accountId }) =>
        <div key={id} className="flex items-center gap-2 border-t border-line pt-3">
          <div className="min-w-0 flex-1">
            <p className="font-semibold break-words">{label}</p>
            <span className="text-xs text-ink-secondary">{accountId ? 'Account' : localLabel}</span>
          </div>
          <Link to="/safe-route" state={{ destination: { label, lat, lng } }}
            className="flex items-center gap-1 text-accent text-sm font-semibold min-h-11"><Route size={16} /> Plan route</Link>
          <button aria-label={'Remove ' + label} disabled={busy} className="p-3 text-ink-secondary"
            onClick={() => change(null, { id, accountId }, Boolean(accountId))}><Trash2 size={17} /></button>
        </div>)}
      {!places.length && <p className="text-sm">Choose a destination in Safe Route and open Saved places to save it.</p>}
      {message && <p role="status" className="text-sm">{message}</p>}
      <Link to="/safe-route" className="inline-flex items-center gap-2 text-accent font-semibold min-h-11">Open Safe Route</Link>
    </Card>
    <Card padding="p-4" className="space-y-4">
      {isNeonAuthEnabled ? <AccountPanel user={user} onUser={setUser} /> :
        <p className="text-sm">For account saves, <a className="text-accent underline" target="_blank" rel="noreferrer"
          href="https://crime-prediction-india.vercel.app/account">sign in on the CrimeSafe website</a>. Device saves stay separate.</p>}
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-accent border-t border-line pt-3">
        <Link to="/privacy">Privacy policy</Link>
        <Link to="/delete-account">Delete account</Link>
      </div>
    </Card>
  </div>;
}
