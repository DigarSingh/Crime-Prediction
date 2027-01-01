import React, { useState } from 'react';
import { Download, Trash2 } from 'lucide-react';
import { Button, Card } from './ui';

const key = 'crimesafe.route.offline.v1';

function readRoute() {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}

function RouteSketch({ route, stations }) {
  const points = [...route.waypoints, ...stations.map(s => [s.latitude, s.longitude])];
  const lat = points.map(p => p[0]);
  const lon = points.map(p => p[1]);
  const north = Math.max(...lat), west = Math.min(...lon);
  const k = Math.cos(north * Math.PI / 180);
  const scale = Math.min(530 / ((Math.max(...lon) - west) * k || 0.00001), 220 / (north - Math.min(...lat) || 0.00001));
  const xy = ([a, b]) => [35 + (b - west) * k * scale, 30 + (north - a) * scale];
  return <svg viewBox="0 0 600 280" className="w-full max-w-xl bg-subtle rounded" aria-label="Saved route outline with stations, north up">
    <polyline points={route.waypoints.map(xy).join(' ')} fill="none" stroke="#218e77" strokeWidth="4" />
    {[route.waypoints[0], route.waypoints.at(-1), ...stations.map(s => [s.latitude, s.longitude])].map((p, i) => {
      const [x, y] = xy(p);
      return <g key={i} transform={`translate(${x},${y})`}>
        <circle r="12" fill={i < 2 ? '#175c76' : '#364458'} />
        <text textAnchor="middle" y="5" fill="white" fontSize="14">{i === 0 ? 'A' : i === 1 ? 'B' : i - 1}</text>
      </g>;
    })}
  </svg>;
}

export default function OfflineRoute({ route, stations }) {
  const [saved, setSaved] = useState(readRoute);
  const [message, setMessage] = useState('');
  function save() {
    try {
      const data = { route, stations: stations.slice(0, 8), savedAt: new Date().toLocaleString() };
      localStorage.setItem(key, JSON.stringify(data));
      setSaved(data);
      setMessage('Route and contacts saved on this device.');
    } catch { setMessage('Device storage unavailable.'); }
  }
  if (!route && !saved && !message) return null;
  return <Card padding="p-3" className={`space-y-2 text-xs text-ink-secondary ${saved && !navigator.onLine ? 'order-first' : ''}`}>
    <div className="flex items-center gap-3 flex-wrap">
      <strong className="text-ink">Offline access</strong>
      <a className="text-accent underline" href="tel:112">Emergency 112</a>
      {route && <Button size="sm" variant="secondary" onClick={save}><Download size={14} />{saved ? 'Replace offline route' : 'Save route on device'}</Button>}
      <span role="status">{message}</span>
    </div>
    {saved && <details open={!navigator.onLine}>
      <summary className="font-semibold cursor-pointer">Saved route · {saved.route.distance} · {saved.savedAt}</summary>
      <p className="my-2">North up. This route outline has no street tiles or live updates. Anyone using this browser can see the saved route.</p>
      <RouteSketch {...saved} />
      <ol className="list-decimal pl-5 my-3">{saved.stations.map(s => <li key={s.id}>{s.name} · <a href={'tel:' + s.phone} className="underline">{s.phone}</a></li>)}</ol>
      <ol className="list-decimal pl-5 my-3">{saved.route.steps.map((s, i) => <li key={i}>{s.instruction}</li>)}</ol>
      <Button size="sm" variant="secondary" onClick={() => { localStorage.removeItem(key); setSaved(null); setMessage('Offline copy removed.'); }}><Trash2 size={14} />Remove offline copy</Button>
    </details>}
  </Card>;
}
