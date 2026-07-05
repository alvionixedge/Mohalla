import { badRequest } from './errors.js';

// `typeof NaN === 'number'` is a classic footgun — parseFloat(undefined) and
// parseFloat('garbage') both yield NaN, which would otherwise sail through a
// bare `typeof x !== 'number'` check and blow up deeper in the stack (e.g.
// inside h3-js) instead of failing cleanly with a 400.
export function isFiniteLatLng(lat, lng) {
  return typeof lat === 'number' && typeof lng === 'number' &&
    Number.isFinite(lat) && Number.isFinite(lng) &&
    lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

export function assertLatLng(lat, lng, message = 'lat and lng are required, finite numbers within valid range') {
  if (!isFiniteLatLng(lat, lng)) throw badRequest(message);
}
