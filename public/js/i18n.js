let manifest = [];
let currentLang = 'en';
let strings = {};
let fallbackStrings = {};

export async function loadManifest() {
  const res = await fetch('/locales/manifest.json');
  manifest = await res.json();
  return manifest;
}

export function getManifest() {
  return manifest;
}

export function localeMeta(code) {
  return manifest.find((l) => l.code === code) || manifest.find((l) => l.code === 'en');
}

async function loadStrings(code) {
  try {
    const res = await fetch(`/locales/${code}.json`);
    if (!res.ok) throw new Error(`${res.status}`);
    return await res.json();
  } catch {
    console.warn(`[i18n] no translation bundle for "${code}", falling back to English`);
    return null;
  }
}

export async function setLanguage(code) {
  if (Object.keys(fallbackStrings).length === 0) {
    fallbackStrings = await loadStrings('en');
  }
  const meta = localeMeta(code) || { code: 'en', dir: 'ltr', status: 'stub' };
  const loaded = meta.status === 'complete' ? await loadStrings(code) : null;
  strings = loaded || fallbackStrings;
  currentLang = meta.status === 'complete' && loaded ? code : 'en';

  document.documentElement.lang = currentLang;
  document.documentElement.dir = loaded ? meta.dir : 'ltr';
  applyStaticTranslations();
  return currentLang;
}

export function getLanguage() {
  return currentLang;
}

export function t(key, vars = {}) {
  let str = strings[key] ?? fallbackStrings[key] ?? key;
  for (const [k, v] of Object.entries(vars)) {
    str = str.replaceAll(`{${k}}`, v);
  }
  return str;
}

// Applies data-i18n / data-i18n-title / data-i18n-placeholder attributes found
// anywhere currently in the DOM. Views call this again after rendering.
export function applyStaticTranslations(root = document) {
  root.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.getAttribute('data-i18n'));
  });
  root.querySelectorAll('[data-i18n-title]').forEach((el) => {
    el.title = t(el.getAttribute('data-i18n-title'));
  });
  root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    el.placeholder = t(el.getAttribute('data-i18n-placeholder'));
  });
}
