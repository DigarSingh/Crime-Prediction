import { createAuthClient } from '@neon/auth';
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
export const isNeonAuthEnabled = Boolean(NEON_AUTH_URL);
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

export async function fetchNeonReports(limit = 5) {
  if (!NEON_FUNCTION_URL) return null;
  const safeLimit = Math.max(1, Math.min(50, Number(limit) || 5));
  const res = await fetch(`${NEON_FUNCTION_URL}/reports?limit=${safeLimit}`);
  if (!res.ok) {
    throw new Error(`Neon reports returned ${res.status}.`);
  }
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

export async function requestNeonAiBrief({ city, focus, token }) {
  if (!NEON_FUNCTION_URL) {
    throw new Error('VITE_NEON_FUNCTION_URL is not configured.');
  }
  const res = await fetch(`${NEON_FUNCTION_URL}/ai/brief`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ city, focus }),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}
