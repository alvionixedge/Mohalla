import { loadManifest, setLanguage, getManifest, getLanguage } from './i18n.js';
import { state, currentUser } from './state.js';
import { registerRoute, registerAction, startRouter } from './router.js';
import { renderAuthView } from './views/auth.js';
import { renderLocationView } from './views/location.js';
import { renderFeedView } from './views/feed.js';
import { renderBusinessView } from './views/business.js';
import { renderSocietyView } from './views/society.js';
import { renderProfileView } from './views/profile.js';
import { openComposer } from './views/compose.js';

async function bootstrap() {
  await loadManifest();
  const initialLang = currentUser()?.preferred_lang || navigator.language?.slice(0, 2) || 'en';
  await setLanguage(initialLang);
  populateLangSwitcher();

  const locationIndicator = document.getElementById('locationIndicator');
  if (state.location) locationIndicator.textContent = state.location.label;
  locationIndicator.addEventListener('click', () => { location.hash = ''; renderLocationView(document.getElementById('app')); });

  const avatarImg = document.getElementById('profileAvatar');
  if (currentUser()?.avatar_url) avatarImg.src = currentUser().avatar_url;

  registerRoute('auth', renderAuthView, { requiresAuth: false, requiresLocation: false });
  registerRoute('location-setup', renderLocationView, { requiresAuth: true, requiresLocation: false });
  registerRoute('feed', renderFeedView, { requiresAuth: false, requiresLocation: true });
  registerRoute('business', renderBusinessView, { requiresAuth: false, requiresLocation: true });
  registerRoute('society', renderSocietyView, { requiresAuth: true, requiresLocation: true });
  registerRoute('profile', renderProfileView, { requiresAuth: true, requiresLocation: false });
  registerAction('compose', openComposer);

  startRouter();
}

function populateLangSwitcher() {
  const select = document.getElementById('langSwitcher');
  select.innerHTML = '';
  getManifest().filter((l) => l.status === 'complete').forEach((l) => {
    const opt = document.createElement('option');
    opt.value = l.code;
    opt.textContent = l.native;
    select.appendChild(opt);
  });
  select.value = getLanguage();
  select.addEventListener('change', async () => {
    await setLanguage(select.value);
    window.location.reload();
  });
}

bootstrap();
