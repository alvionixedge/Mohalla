import { isLoggedIn, state } from './state.js';
import { applyStaticTranslations } from './i18n.js';

const routes = new Map();
let currentRoute = null;
const appEl = document.getElementById('app');
const bottomNav = document.getElementById('bottomNav');

export function registerRoute(name, renderFn, { requiresAuth = true, requiresLocation = true } = {}) {
  routes.set(name, { renderFn, requiresAuth, requiresLocation });
}

export function registerAction(name, actionFn) {
  routes.set(name, { actionFn });
}

export function navigate(name) {
  window.location.hash = `#/${name}`;
}

async function handleHashChange() {
  const hash = window.location.hash.replace(/^#\//, '') || 'feed';
  const route = routes.get(hash) || routes.get('feed');
  const routeName = routes.has(hash) ? hash : 'feed';

  if (route.actionFn) {
    // Action routes (like "compose") don't replace the page — they run and
    // then restore the hash to whatever view was showing before.
    window.location.hash = currentRoute ? `#/${currentRoute}` : '#/feed';
    route.actionFn();
    return;
  }

  if (route.requiresAuth && !isLoggedIn()) {
    routes.get('auth').renderFn(appEl);
    updateNav(null);
    applyStaticTranslations(appEl);
    return;
  }

  if (route.requiresLocation && !state.location) {
    routes.get('location-setup').renderFn(appEl);
    updateNav(null);
    applyStaticTranslations(appEl);
    return;
  }

  currentRoute = routeName;
  updateNav(routeName);
  appEl.innerHTML = '';
  await route.renderFn(appEl);
  applyStaticTranslations(appEl);
}

function updateNav(routeName) {
  bottomNav.hidden = !routeName;
  bottomNav.querySelectorAll('.bottom-nav__item').forEach((item) => {
    item.classList.toggle('is-active', item.dataset.route === routeName);
  });
}

export function startRouter() {
  window.addEventListener('hashchange', handleHashChange);
  handleHashChange();
}

export function rerenderCurrent() {
  handleHashChange();
}
