const DEFAULT_BASE = import.meta.env.VITE_API_URL || 'http://localhost:4000';

// Every packaged copy of the app is built once and handed to different people pointing at
// different panels (the owner's own machine, a friend's failover copy, etc.) - the address
// can't be baked in at build time. Stored per-install in localStorage, editable from the
// login screen; defaults to this machine's own bundled backend.
export function getApiBase() {
  return localStorage.getItem('panel_api_base') || DEFAULT_BASE;
}

export function setApiBase(url) {
  const clean = url.trim().replace(/\/+$/, '');
  localStorage.setItem('panel_api_base', clean);
}

function getToken() {
  return localStorage.getItem('panel_token');
}

async function request(method, path, body) {
  const headers = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(getApiBase() + path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });

  if (res.status === 401) {
    localStorage.removeItem('panel_token');
    localStorage.removeItem('panel_user');
    if (!path.includes('/auth/')) window.location.hash = '#/login';
  }

  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const err = new Error(data?.error || `request-failed-${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, body) => request('POST', path, body),
  patch: (path, body) => request('PATCH', path, body),
  del: (path) => request('DELETE', path)
};

export function wsUrl() {
  const base = new URL(getApiBase());
  const proto = base.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${base.host}/ws/live?token=${encodeURIComponent(getToken() || '')}`;
}

export { getToken };
