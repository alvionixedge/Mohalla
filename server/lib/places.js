import { config } from '../config.js';

export const GEO_PROVIDER = config.places.googleMapsApiKey ? 'google' : 'nominatim';

// "Set your location" search box: Google Places Autocomplete+Details when a
// key is configured, else free OpenStreetMap Nominatim (no key required).
export async function searchPlaces(query, { countryCode = 'in' } = {}) {
  if (!query || query.trim().length < 2) return [];

  if (GEO_PROVIDER === 'google') {
    const url = new URL('https://maps.googleapis.com/maps/api/place/autocomplete/json');
    url.searchParams.set('input', query);
    url.searchParams.set('components', `country:${countryCode}`);
    url.searchParams.set('key', config.places.googleMapsApiKey);
    const res = await fetch(url);
    const json = await res.json();
    return (json.predictions || []).map((p) => ({
      label: p.description,
      placeId: p.place_id,
      provider: 'google'
    }));
  }

  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('format', 'json');
  url.searchParams.set('countrycodes', countryCode);
  url.searchParams.set('limit', '5');
  url.searchParams.set('q', query);
  const res = await fetch(url, { headers: { 'User-Agent': 'MohallaConnect/1.0 (contact: support@mohalla.in)' } });
  const json = await res.json();
  return (json || []).map((p) => ({
    label: p.display_name,
    lat: parseFloat(p.lat),
    lng: parseFloat(p.lon),
    provider: 'nominatim'
  }));
}

export async function placeDetails(placeId) {
  if (GEO_PROVIDER !== 'google') {
    throw new Error('placeDetails is only available with GOOGLE_MAPS_API_KEY set — Nominatim results already include lat/lng');
  }
  const url = new URL('https://maps.googleapis.com/maps/api/place/details/json');
  url.searchParams.set('place_id', placeId);
  url.searchParams.set('fields', 'geometry,formatted_address');
  url.searchParams.set('key', config.places.googleMapsApiKey);
  const res = await fetch(url);
  const json = await res.json();
  const loc = json.result?.geometry?.location;
  if (!loc) throw new Error('Place details not found');
  return { lat: loc.lat, lng: loc.lng, address: json.result.formatted_address };
}

// Reverse geocoding for "use my current location".
export async function reverseGeocode(lat, lng) {
  if (GEO_PROVIDER === 'google') {
    const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
    url.searchParams.set('latlng', `${lat},${lng}`);
    url.searchParams.set('key', config.places.googleMapsApiKey);
    const res = await fetch(url);
    const json = await res.json();
    return json.results?.[0]?.formatted_address || null;
  }
  const url = new URL('https://nominatim.openstreetmap.org/reverse');
  url.searchParams.set('format', 'json');
  url.searchParams.set('lat', String(lat));
  url.searchParams.set('lon', String(lng));
  const res = await fetch(url, { headers: { 'User-Agent': 'MohallaConnect/1.0 (contact: support@mohalla.in)' } });
  const json = await res.json();
  return json.display_name || null;
}
