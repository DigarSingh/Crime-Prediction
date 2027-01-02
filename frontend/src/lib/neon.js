import { createAuthClient } from '@neon/auth';
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { accountFetch } from './androidAccountTransport';
import { createRealtimeClient } from '@neon/realtime/client';

function resolvePublicUrl(raw) {
  const trimmed = (raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (trimmed.startsWith('/') && typeof window !== 'undefined') {
    return `${window.location.origin}${trimmed}`;
  }
  return trimmed;
}

export const NEON_FUNCTION_URL = resolvePublicUrl(import.meta.env.VITE_NEON_FUNCTION_URL);
export const NEON_REALTIME_URL = (import.meta.env.VITE_NEON_REALTIME_URL || '').trim().replace(/\/+$/, '');
export const NEON_AUTH_URL = resolvePublicUrl(import.meta.env.VITE_NEON_AUTH_URL);

export const isNeonRealtimeEnabled = Boolean(NEON_FUNCTION_URL && NEON_REALTIME_URL);
const android = import.meta.env.MODE === 'android';
const nativeAccount = android && Capacitor.getPlatform() === 'android' &&
  NEON_AUTH_URL === 'https://crime-prediction-india.vercel.app/neon-auth' &&
  NEON_FUNCTION_URL === 'https://crime-prediction-india.vercel.app/neon-api';
if (nativeAccount) {
  window.fetch = accountFetch(window.fetch.bind(window), options => CapacitorHttp.request(options));
}
export const isNeonAuthEnabled = android ? nativeAccount : Boolean(NEON_AUTH_URL);
export const isNeonFunctionEnabled = Boolean(NEON_FUNCTION_URL);

let _realtimeClient = null;
let _authClient = null;

export function getRealtimeClient() {
  if (!isNeonRealtimeEnabled) return null;
  if (!_realtimeClient) {
    _realtimeClient = createRealtimeClient({ url: NEON_REALTIME_URL });
  }
  return _realtimeClient;
}

export function getNeonAuthClient() {
  if (!isNeonAuthEnabled) return null;
  if (!_authClient) {
    _authClient = createAuthClient(NEON_AUTH_URL);
  }
  return _authClient;
}

export async function fetchSealedReports() {
  if (!NEON_FUNCTION_URL) {
    throw new Error('VITE_NEON_FUNCTION_URL is not configured.');
  }
  const res = await fetch(`${NEON_FUNCTION_URL}/reports/live`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`Could not seal live reports query (${res.status}).`);
  }
  return res.json();
}

export async function fetchNeonReports(limit = 5, opts = {}) {
  if (!NEON_FUNCTION_URL) return null;
  const safeLimit = Math.max(1, Math.min(50, Number(limit) || 5));
  const params = new URLSearchParams({ limit: String(safeLimit) });
  if (opts.status) params.set('status', String(opts.status));
  if (opts.includeCoords) params.set('includeCoords', '1');
  const res = await fetch(`${NEON_FUNCTION_URL}/reports?${params.toString()}`);
  if (!res.ok) {
    throw new Error(`Neon reports returned ${res.status}.`);
  }
  return res.json();
}

export async function fetchNeonStations(q = '', city = '') {
  if (!NEON_FUNCTION_URL) return null;
  const params = new URLSearchParams({ limit: '25' });
  if (q.trim()) params.set('q', q.trim());
  if (city.trim()) params.set('city', city.trim());
  const res = await fetch(`${NEON_FUNCTION_URL}/stations?${params.toString()}`);
  if (!res.ok) throw new Error(`Neon stations returned ${res.status}.`);
  return res.json();
}

export async function fetchWatchlist(token) {
  if (!NEON_FUNCTION_URL || !token) return { success: false, items: [] };
  const res = await fetch(`${NEON_FUNCTION_URL}/watchlist`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`Watchlist fetch returned ${res.status}.`);
  return res.json();
}

export async function addWatchlistItem(item, token) {
  if (!NEON_FUNCTION_URL || !token) throw new Error('Sign in with Neon Auth first.');
  const res = await fetch(`${NEON_FUNCTION_URL}/watchlist`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(item),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || `Save failed (${res.status}).`);
  return data;
}

export async function deleteWatchlistItem(id, token) {
  if (!NEON_FUNCTION_URL || !token) throw new Error('Sign in with Neon Auth first.');
  const res = await fetch(`${NEON_FUNCTION_URL}/watchlist/${id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || `Delete failed (${res.status}).`);
  return data;
}

export async function fetchSafetyDigests(limit = 6) {
  if (!NEON_FUNCTION_URL) return null;
  const res = await fetch(`${NEON_FUNCTION_URL}/digests?limit=${Math.max(1, Math.min(24, limit))}`);
  if (!res.ok) throw new Error(`Digests returned ${res.status}.`);
  return res.json();
}

export async function fetchNeonHealth() {
  if (!NEON_FUNCTION_URL) return null;
  const res = await fetch(`${NEON_FUNCTION_URL}/health`);
  if (!res.ok) {
    throw new Error(`Neon Function health returned ${res.status}.`);
  }
  return res.json();
}

export async function fetchNeonAiStatus() {
  if (!NEON_FUNCTION_URL) return null;
  const res = await fetch(`${NEON_FUNCTION_URL}/ai/status`);
  if (!res.ok) {
    throw new Error(`Neon AI Gateway status returned ${res.status}.`);
  }
  return res.json();
}

export async function requestNeonAiBrief({
  city,
  focus,
  lang = 'en',
  riskTier,
  forecastTotal,
  low90,
  high90,
  token,
}) {
  if (!NEON_FUNCTION_URL) {
    throw new Error('VITE_NEON_FUNCTION_URL is not configured.');
  }
  const res = await fetch(`${NEON_FUNCTION_URL}/ai/brief`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ city, focus, lang, riskTier, forecastTotal, low90, high90 }),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}
