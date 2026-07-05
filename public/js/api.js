import { state, setSession } from './state.js';

class ApiError extends Error {
  constructor(status, body) {
    super(body?.message || `Request failed (${status})`);
    this.status = status;
    this.code = body?.error;
  }
}

let refreshPromise = null;

async function doRefresh() {
  if (!state.session?.refresh_token) throw new ApiError(401, { message: 'Not logged in' });
  const res = await fetch('/v1/auth/refresh', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: state.session.refresh_token })
  });
  if (!res.ok) {
    setSession(null);
    throw new ApiError(res.status, await safeJson(res));
  }
  const session = await res.json();
  setSession(session);
  return session;
}

async function safeJson(res) {
  try { return await res.json(); } catch { return null; }
}

export async function api(path, { method = 'GET', body, auth = true, isForm = false } = {}) {
  const headers = {};
  if (!isForm) headers['Content-Type'] = 'application/json';
  if (auth && state.session?.access_token) headers.Authorization = `Bearer ${state.session.access_token}`;

  const doFetch = () => fetch(path, {
    method,
    headers,
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined
  });

  let res = await doFetch();

  if (res.status === 401 && auth && state.session?.refresh_token) {
    refreshPromise = refreshPromise || doRefresh().finally(() => { refreshPromise = null; });
    try {
      await refreshPromise;
      headers.Authorization = `Bearer ${state.session.access_token}`;
      res = await doFetch();
    } catch {
      // fall through to normal error handling below with the original 401
    }
  }

  if (!res.ok) throw new ApiError(res.status, await safeJson(res));
  if (res.status === 204) return null;
  return res.json();
}

export { ApiError };
