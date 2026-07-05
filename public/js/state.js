const STORAGE_KEY = 'mohalla.session';
const LOCATION_KEY = 'mohalla.location';

function load(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export const state = {
  session: load(STORAGE_KEY, null), // { access_token, refresh_token, user }
  location: load(LOCATION_KEY, null) // { lat, lng, label }
};

export function setSession(session) {
  state.session = session;
  if (session) localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  else localStorage.removeItem(STORAGE_KEY);
}

export function setLocation(location) {
  state.location = location;
  localStorage.setItem(LOCATION_KEY, JSON.stringify(location));
}

export function isLoggedIn() {
  return Boolean(state.session?.access_token);
}

export function currentUser() {
  return state.session?.user || null;
}
