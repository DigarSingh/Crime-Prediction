import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CircleMarker, MapContainer, Polyline, TileLayer, useMap } from 'react-leaflet';
import { Link } from 'react-router-dom';
import { api, API_URL } from '../api/client';
import { directions, distance, nextGuidance, reliable, updateProgress } from '../lib/navigation';
import { alertDevice, enableAlerts, native, speakCue, stopVoice, track, voiceAvailable } from '../lib/journeyDevice';
import { Button, Card } from './ui';
import { getTileConfig } from './MapHelpers';
import { ContactList, useContacts } from './TrustedContacts';
import { journeySms } from '../lib/trustedContacts';
import { newReportNotice, summarizeReports } from '../lib/nearbyAlerts';
import { useTheme } from '../context/ThemeContext';
import { LocateFixed, Radar } from 'lucide-react';

const send = (action, token, fields = {}) => api.post('/api/journeys/' + action, { token, ...fields }).then(r => r.data);
const clock = seconds => new Date(seconds * 1000).toLocaleTimeString();

function Follow({ point }) {
  const map = useMap();
  const [follow, setFollow] = useState(true);
  useEffect(() => {
    const pause = () => setFollow(false);
    map.on('dragstart', pause);
    return () => { map.off('dragstart', pause); };
  }, [map]);
  useEffect(() => { if (point && follow) map.panTo(point, { animate: false }); }, [map, point, follow]);
  if (follow || !point) return null;
  return <button type="button" className="absolute right-3 bottom-7 z-[800] flex items-center gap-1 bg-surface text-ink min-h-11 px-3 rounded-xl shadow-raised font-semibold"
    onClick={event => { event.stopPropagation(); setFollow(true); }}>
    <LocateFixed size={16} /> Recenter
  </button>;
}

function JourneyMap({ point, route }) {
  const { theme } = useTheme();
  const tile = getTileConfig(theme, 'street');
  return (
    <MapContainer center={point || route.waypoints[0]} zoom={16} className={`w-full rounded-xl isolate ${tile.filterClass}`}
      style={{ height: 'clamp(220px, 35dvh, 380px)' }}>
      <TileLayer url={tile.url} attribution={tile.attribution} />
      {route && <Polyline positions={route.waypoints} color={theme === 'dark' ? '#58e1cc' : '#186954'} weight={6} />}
      {point && <CircleMarker center={point} radius={9} color="white" fillColor="#175c76" fillOpacity={1} />}
      <Follow point={point} />
    </MapContainer>
  );
}

export function JourneyViewer() {
  const [trip, setTrip] = useState(null);
  const [error, setError] = useState('');
  const [alerts, setAlerts] = useState(false);
  const last = useRef('');
  const [token, setToken] = useState(window.location.hash.slice(1));
  useEffect(() => {
    const change = () => { setTrip(null); setToken(window.location.hash.slice(1)); };
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);
  useEffect(() => {
    let live = true, timer;
    async function refresh() {
      try {
        const data = await send('view', token);
        if (!live) return;
        setTrip(data);
        setError('');
        if (alerts && data.status === 'missed' && last.current !== data.due) {
          alertDevice('A journey check-in was missed. Contact the traveller.');
          last.current = data.due;
        }
        if (['arrived', 'stop'].includes(data.status)) return;
      } catch (err) {
        if (!live) return;
        setTrip(null);
        if ([400, 410].includes(err.response?.status)) return setError('This link has expired or is invalid.');
        setError('Updates unavailable. Retrying…');
      }
      timer = setTimeout(refresh, 10000);
    }
    refresh();
    return () => { live = false; clearTimeout(timer); };
  }, [token, alerts]);
  const message = { active: 'Journey underway', missed: 'Missed check-in. Contact the traveller.', arrived: 'Arrived near the destination', stop: 'Sharing ended' };
  return (
    <Card className="space-y-4 text-sm text-ink">
      <h1 role="status" className="text-xl font-bold">{error || message[trip?.status] || 'Checking journey…'}</h1>
      {trip && ['active', 'missed'].includes(trip.status) && <>
        <p>Check-in due at {clock(trip.due)}. Keep this page open to receive updates. A lost connection can also cause a missed check-in.</p>
        <Button variant="secondary" onClick={async () => setAlerts(await enableAlerts().catch(() => false))}>
          {alerts ? 'Alerts enabled' : 'Enable missed check-in alerts'}
        </Button>
        {trip.latitude != null ? <>
          <p>Last GPS update at {clock(trip.updated)} · {trip.latitude}, {trip.longitude}</p>
          <JourneyMap point={[trip.latitude, trip.longitude]} />
        </> : <p>Waiting for a recent GPS fix.</p>}
      </>}
      <p className="text-ink-muted">Only share this link with trusted people. No emergency services are contacted automatically.</p>
    </Card>
  );
}

export default function Journey({ initial, destination, onExit }) {
  const [route, setRoute] = useState(initial);
  const [point, setPoint] = useState(null);
  const [cue, setCue] = useState('Waiting for GPS…');
  const [guidance, setGuidance] = useState(null);
  const [reason, setReason] = useState('');
  const [voice, setVoice] = useState(false);
  const [alerts, setAlerts] = useState(false);
  const [nearby, setNearby] = useState(null);
  const notified = useRef(new Set());
  const [minutes, setMinutes] = useState(10);
  const [share, setShare] = useState(null);
  const [contacts, setContacts] = useContacts();
  const [recipient, setRecipient] = useState('');
  const [confirmShare, setConfirmShare] = useState(false);
  const [notice, setNotice] = useState('');
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [ended, setEnded] = useState('');
  const owner = useRef(null);
  const mounted = useRef(true);
  const active = useRef(true);
  const voiceOn = useRef(false);
  const spokenKey = useRef('');
  const currentKey = useRef('');
  const alertsOn = useRef(false);
  const checkAt = useRef(Date.now() + minutes * 60000);
  const prompted = useRef(false);
  const lastStop = useRef(null);
  const routeRef = useRef(route);
  const currentSteps = useMemo(() => directions(route), [route]);
  const url = share && (import.meta.env.VITE_SHARE_ORIGIN || window.location.origin) + '/journey#' + share.viewer;

  useEffect(() => {
    if (!alerts || !nearby?.ids || ended) return;
    const notice = newReportNotice(nearby, notified.current);
    if (notice) alertDevice(notice);
  }, [alerts, nearby, ended]);

  function announce(instruction) {
    spokenKey.current = currentKey.current;
    speakCue(instruction, () => {
      voiceOn.current = false;
      setVoice(false);
      setReason('Voice guidance unavailable. Check your device speech settings.');
    });
  }

  function ask(message, early = false) {
    if (prompted.current) return;
    prompted.current = true;
    setPrompt(message);
    if (alertsOn.current) alertDevice(message);
    if (early && owner.current) send('prompt', owner.current).catch(() => setNotice('Unable to update contact page.'));
  }

  async function closeShare(action) {
    setRecipient('');
    const token = owner.current;
    if (!token) return;
    owner.current = null;
    setShare(null);
    try {
      await send(action, token);
      setNotice('Sharing ended.');
    } catch {
      setNotice('Could not confirm cancellation. GPS uploads stopped. Old fixes become unavailable after two minutes.');
    }
  }

  function finish(action) {
    active.current = false;
    setEnded(action === 'arrived' ? 'Arrived near destination' : 'Journey ended');
    closeShare(action);
  }

  useEffect(() => {
    mounted.current = true;
    const leave = () => {
      if (!owner.current) return;
      const token = owner.current;
      owner.current = null;
      setShare(null);
      fetch(API_URL + '/api/journeys/stop', {
        method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      }).catch(() => {});
    };
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      mounted.current = false;
      if (owner.current) send('stop', owner.current).catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (ended) return;
    let live = true, progress = {}, lastGood = 0, lastSent = 0, lastPoll = 0, nextRoute = 0;
    let rerouting = false, steps = directions(initial);
    let guidanceState = null;
    function pauseGuidance(message) {
      guidanceState = null;
      setGuidance(null);
      setCue(message);
      if (voiceOn.current && spokenKey.current) stopVoice();
      spokenKey.current = currentKey.current = '';
    }
    let requestId = 0;
    const controller = new AbortController();
    const invalid = () => {
      if (!live) return;
      requestId++;
      // Allow a quicker refresh on recovery without polling on every noisy fix.
      lastPoll = Math.min(lastPoll, Date.now() - 20000);
      setNearby(null);
      progress = {};
      lastStop.current = null;
      setPoint(null);
      setReason('');
      pauseGuidance('GPS unavailable or inaccurate. Guidance paused.');
    };
    async function reroute(p) {
      const deviation = progress.since;
      rerouting = true;
      setReason('Finding a new road route…');
      try {
        const { data } = await api.post('/api/safe-route', {
          origin_lat: p[0], origin_lon: p[1], dest_lat: destination.lat, dest_lon: destination.lng,
        }, { signal: controller.signal });
        if (!live || !active.current || progress.since !== deviation) return;
        const next = data.route?.safest_route;
        if (!next?.steps?.length || next.waypoints?.length < 2 ||
            distance(next.waypoints.at(-1), [destination.lat, destination.lng]) > 150) throw Error();
        routeRef.current = next;
        setRoute(next);
        steps = directions(next);
        progress = {};
        pauseGuidance('Route updated. Waiting for GPS confirmation.');
        setReason('');
      } catch {
        if (live && progress.since === deviation) setReason('Recalculation failed. Previous route retained.');
      } finally {
        nextRoute = Date.now() + 30000;
        rerouting = false;
      }
    }
    async function poll(p) {
      const current = ++requestId;
      try {
        const { data } = await api.post('/api/nearby-insights', { latitude: p[0], longitude: p[1] }, { signal: controller.signal });
        if (live && current === requestId) setNearby(summarizeReports(data));
      } catch {
        if (live && current === requestId) setNearby({ error: true });
      }
    }
    const stop = track(fix => {
      const now = Date.now();
      if (!live || !active.current) return;
      if (!reliable(fix, now)) return invalid();
      const p = [fix.latitude, fix.longitude];
      lastGood = now;
      setPoint(p);
      if (now - lastPoll >= 30000) { lastPoll = now; poll(p); }
      progress = updateProgress(progress, p, routeRef.current, now);
      if (progress.arrived) return finish('arrived');
      if (!lastStop.current || distance(p, lastStop.current.point) > 45) lastStop.current = { point: p, time: now };
      if (now - lastStop.current.time >= 300000) ask('You have stopped for five minutes. Are you okay?', true);
      if (owner.current && now - lastSent >= 10000) {
        lastSent = now;
        const token = owner.current;
        send('fix', token, { latitude: p[0], longitude: p[1] }).catch(err => {
          if (token !== owner.current) return;
          if (err.response?.status === 410) {
            owner.current = null;
            setShare(null);
            setNotice('Sharing expired.');
          } else setNotice('Location update failed. Retrying on the next GPS fix.');
        });
      }
      if (progress.off) {
        pauseGuidance('Off route. Turn guidance paused.');
        if (progress.reroute && !rerouting && now >= nextRoute) {
          ask('You left the planned route. Are you okay?', true);
          reroute(p);
        }
        return;
      }
      setReason('');
      guidanceState = nextGuidance(steps, progress.match.along, guidanceState);
      setGuidance(guidanceState);
      setCue(guidanceState.cue);
      currentKey.current = guidanceState.key;
      if (voiceOn.current && currentKey.current !== spokenKey.current) announce(guidanceState.speech);
    }, invalid);
    const timer = setInterval(() => {
      if (lastGood && Date.now() - lastGood > 15000) { invalid(); lastGood = 0; }
      if (Date.now() >= checkAt.current) ask('Your scheduled check-in is due. Are you okay?');
    }, 1000);
    return () => {
      live = false;
      controller.abort();
      stop();
      clearInterval(timer);
      if (voiceOn.current) stopVoice();
    };
  }, [ended, initial, destination]);

  async function startSharing() {
    setConfirmShare(false);
    setBusy(true);
    try {
      const data = await send('start', null, { minutes });
      if (!mounted.current || !active.current) return send('stop', data.owner).catch(() => {});
      owner.current = data.owner;
      setShare(data);
      checkAt.current = data.due * 1000;
      setNotice('Sharing is active. Only send the private link to someone you trust.');
    } catch { setNotice('Unable to start sharing. Check your connection.'); }
    finally { setBusy(false); }
  }

  async function checkIn() {
    setBusy(true);
    try {
      const data = owner.current && await send('check', owner.current);
      checkAt.current = data ? data.due * 1000 : Date.now() + minutes * 60000;
      prompted.current = false;
      lastStop.current = null;
      setPrompt('');
      setNotice('Checked in. Next check-in at ' + clock(checkAt.current / 1000));
    } catch { setNotice('Check-in failed. Please retry or contact your trusted person directly.'); }
    finally { setBusy(false); }
  }

  if (ended) return <Card className="space-y-3 text-ink"><h1>{ended}</h1><p>{notice}</p><Button onClick={onExit}>Back to routes</Button></Card>;
  return (
    <div className="space-y-4 text-sm text-ink">
      <header className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="font-bold text-lg leading-tight">Journey Guardian</h1>
          <p className="text-xs text-ink-secondary mt-1 break-words">{destination.label}</p>
        </div>
        <Button variant="danger" size="sm" className="min-h-11" onClick={() => finish('stop')}>End journey</Button>
      </header>
      {prompt && <Card role="alert" className="space-y-3 border-risk-med">
        <strong>{prompt}</strong> <Button disabled={busy} onClick={checkIn}>I'm okay</Button> <Link to="/emergency">Emergency</Link>
      </Card>}
      <div className="grid lg:grid-cols-3 gap-4">
        <Card padding="p-3 sm:p-5" className="space-y-3 min-w-0 lg:col-span-2">
          <h2 role="status" className="font-bold text-lg">{cue}</h2>
          {guidance && <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-secondary">
            <strong className="text-accent">{guidance.remaining} remaining</strong>
            {guidance.following && <span>Then {guidance.following}</span>}
          </div>}
          {reason && <p>{reason}</p>}
          <JourneyMap point={point} route={route} />
          <section className="bg-canvas rounded-xl border border-line p-3 space-y-1.5" aria-label="Nearby reports" aria-live="polite">
            <h3 className="flex items-center gap-2 font-bold">
              <Radar size={17} className="text-accent" /> Nearby reports
            </h3>
            {nearby?.ids ? <>
              <p className="text-sm">
                {nearby.close && <><strong className={nearby.close.length ? 'text-risk-med' : ''}>{nearby.close.length}</strong> within 500 m · </>}
                <strong>{nearby.ids.length}</strong> within 1 km
              </p>
              <p className="text-xs text-ink-secondary">Verified reports submitted in the past 24 hours. Updates every 30 seconds with GPS.</p>
            </> : <p className="text-xs text-ink-secondary">{!point ? 'Waiting for accurate GPS.' :
              nearby?.error ? 'Report feed unavailable. Retrying with GPS.' : 'Checking nearby reports…'}</p>}
          </section>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" disabled={!voiceAvailable} aria-pressed={voice} onClick={() => {
              voiceOn.current = !voice; setVoice(!voice);
              if (voice) stopVoice();
              else if (guidance) announce(guidance.speech);
            }}>{voice ? 'Mute voice' : 'Enable voice'}</Button>
            {voice && <Button variant="secondary" disabled={!guidance} onClick={() => announce(guidance.speech)}>Replay cue</Button>}
            <Button variant="secondary" aria-pressed={alerts} onClick={async () => {
              const ok = !alerts && await enableAlerts().catch(() => false);
              alertsOn.current = ok; setAlerts(ok);
              if (!alerts && !ok) setNotice('Device alerts unavailable. In-app updates remain active.');
            }}>{alerts ? 'Disable device alerts' : 'Enable device alerts'}</Button>
          </div>
          <details><summary className="cursor-pointer">All driving steps</summary>
            <ol className="list-decimal pl-5">{currentSteps.map((s, i) => <li key={i}
              aria-current={i === guidance?.index ? 'step' : undefined}
              className={i === guidance?.index ? 'font-bold text-accent' : ''}>{s.instruction}</li>)}</ol>
          </details>
        </Card>
        <Card padding="p-3 sm:p-5" className="space-y-4 min-w-0">
          <h2 className="text-base font-bold">Trusted contact</h2>
          <details>
            <summary className="cursor-pointer font-semibold text-accent py-2">Manage contacts</summary>
            <ContactList contacts={contacts} onChange={list => { setContacts(list); setRecipient(''); }} />
          </details>
          <p>{native ? 'Android uses location during the journey, including in the background.' : 'Keep this page open and visible for GPS and alerts.'} Leaving this page ends tracking.</p>
          <label className="block">Check in every{' '}
            <select className="bg-canvas border border-line rounded p-1" disabled={busy || !!share} value={minutes} onChange={e => {
              setMinutes(+e.target.value); checkAt.current = Date.now() + Number(e.target.value) * 60000;
            }}>{[5, 10, 15, 30].map(n => <option key={n} value={n}>{n} min</option>)}</select>
          </label>
          <p className="text-xs text-ink-secondary">Anyone with the link can view your latest location for up to two hours. Their open page flags missed check-ins after a one-minute grace period. No automatic SMS or dispatch.</p>
          {share ? <div className="flex flex-wrap gap-2">
            <Button onClick={async () => {
              try { await navigator.clipboard.writeText(url); setNotice('Link copied.'); }
              catch { setNotice('Select the link below to copy it.'); }
            }}>Copy private link</Button>
            <input aria-label="Private viewer link" className="w-full bg-canvas p-2 rounded" readOnly value={url} onFocus={e => e.target.select()} />
            <Button variant="secondary" onClick={() => closeShare('stop')}>Stop sharing</Button>
            <div className="w-full space-y-2 border-t border-line pt-3">
              {contacts?.length > 0 && <label className="block space-y-1">
                <span className="text-xs font-semibold">SMS recipient</span>
                <select className="w-full min-h-11 bg-canvas text-ink border border-line rounded-lg px-2"
                  value={recipient} onChange={e => setRecipient(e.target.value)}>
                  <option value="">Choose in SMS app</option>
                  {contacts.map(c => <option key={c.phone} value={c.phone}>{c.name} · {c.phone}</option>)}
                </select>
              </label>}
              <p className="text-xs text-ink-secondary">Review the number and message in your SMS app. Anyone with this link can view your location.</p>
              <a className="inline-flex items-center min-h-11 px-3 rounded-lg border border-line-strong text-ink font-semibold"
                href={journeySms(url, recipient)}>
                Draft SMS
              </a>
            </div>
          </div> : confirmShare ? (
            <div className="space-y-2 rounded-md border border-line p-3" role="group" aria-label="Confirm location sharing">
              <p>Start uploading your location and create a viewer link? Only send it to someone you trust.</p>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" onClick={() => setConfirmShare(false)}>Cancel</Button>
                <Button disabled={busy || !point || !!prompt} onClick={startSharing}>Start sharing</Button>
              </div>
            </div>
          ) : <Button disabled={busy || !point || !!prompt} onClick={() => setConfirmShare(true)}>Share live location</Button>}
          <p role="status">{notice}</p>
          <Button variant="secondary" disabled={busy} onClick={checkIn}>Check in now</Button>
        </Card>
      </div>
    </div>
  );
}
