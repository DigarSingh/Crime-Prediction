import axios from 'axios';

export const API_URL =
  import.meta.env.VITE_API_URL || 'http://127.0.0.1:5000';

export function getClientId() {
  try {
    let id = localStorage.getItem('crimesafe_client_id');
    if (!id) {
      id = `cs-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`;
      localStorage.setItem('crimesafe_client_id', id);
    }
    return id;
  } catch {
    return 'public';
  }
}

const ADMIN_TOKEN_KEY = 'crimesafe_admin_token';

export function getAdminSessionToken() {
  try {
    return sessionStorage.getItem(ADMIN_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setAdminSessionToken(token) {
  try {
    if (token) sessionStorage.setItem(ADMIN_TOKEN_KEY, token);
    else sessionStorage.removeItem(ADMIN_TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

export function clearAdminSessionToken() {
  try {
    sessionStorage.removeItem(ADMIN_TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

export const api = axios.create({
  baseURL: API_URL,
  withCredentials: true,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  config.headers = config.headers || {};
  config.headers['X-Client-Id'] = getClientId();
  const adminToken = getAdminSessionToken();
  if (adminToken && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${adminToken}`;
  }
  return config;
});

export function extractErrorMessage(err, fallback = 'Request failed. Please verify the API is running.') {
  if (err?.response?.data?.error) return err.response.data.error;
  if (err?.code === 'ECONNABORTED') return 'Request timed out. Please retry.';
  if (err?.message === 'Network Error') return `Cannot reach backend API at ${API_URL}.`;
  return err?.message || fallback;
}
