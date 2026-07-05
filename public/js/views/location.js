import { api } from '../api.js';
import { setLocation } from '../state.js';
import { getCurrentPosition } from '../geo.js';
import { t, applyStaticTranslations } from '../i18n.js';
import { showToast, el } from '../ui.js';
import { rerenderCurrent } from '../router.js';

export function renderLocationView(container) {
  let picked = null; // { lat, lng, label }

  function render() {
    container.innerHTML = '';
    const wrap = el('div', { class: 'auth-screen' }, [
      el('div', { class: 'card' }, [
        el('h1', {}, t('location.title')),
        el('p', {}, t('location.subtitle')),
        el('button', {
          class: 'btn btn--full', id: 'useCurrentBtn',
          onclick: async () => {
            const btn = document.getElementById('useCurrentBtn');
            btn.disabled = true;
            btn.textContent = t('location.detecting');
            try {
              const pos = await getCurrentPosition();
              let label = `${pos.lat.toFixed(4)}, ${pos.lng.toFixed(4)}`;
              try {
                const rev = await api(`/v1/places/reverse?lat=${pos.lat}&lng=${pos.lng}`, { auth: false });
                if (rev.address) label = rev.address;
              } catch { /* reverse geocode is best-effort */ }
              picked = { lat: pos.lat, lng: pos.lng, label };
              renderConfirm();
            } catch (err) {
              showToast(t('location.permissionDenied'), { type: 'error' });
              btn.disabled = false;
              btn.textContent = t('location.useCurrent');
            }
          }
        }, t('location.useCurrent')),
        el('div', { class: 'field', style: 'margin-top:16px' }, [
          el('input', { class: 'input', id: 'searchInput', placeholder: t('location.searchPlaceholder') })
        ]),
        el('button', {
          class: 'btn btn--secondary btn--full', id: 'searchBtn',
          onclick: async () => {
            const q = document.getElementById('searchInput').value.trim();
            if (!q) return;
            const { items } = await api(`/v1/places/search?q=${encodeURIComponent(q)}`, { auth: false });
            renderResults(items);
          }
        }, t('location.searchButton')),
        el('div', { id: 'searchResults' })
      ])
    ]);
    container.appendChild(wrap);
    applyStaticTranslations(container);
  }

  function renderResults(items) {
    const resultsEl = document.getElementById('searchResults');
    resultsEl.innerHTML = '';
    items.forEach((item) => {
      const row = el('div', {
        class: 'card', style: 'padding:10px;cursor:pointer;margin-top:8px',
        onclick: async () => {
          if (item.lat != null && item.lng != null) {
            picked = { lat: item.lat, lng: item.lng, label: item.label };
            renderConfirm();
          } else if (item.placeId) {
            try {
              const details = await api(`/v1/places/details?place_id=${item.placeId}`, { auth: false });
              picked = { lat: details.lat, lng: details.lng, label: item.label };
              renderConfirm();
            } catch {
              showToast(t('common.error'), { type: 'error' });
            }
          }
        }
      }, item.label);
      resultsEl.appendChild(row);
    });
  }

  function renderConfirm() {
    container.innerHTML = '';
    const wrap = el('div', { class: 'auth-screen' }, [
      el('div', { class: 'card' }, [
        el('h1', {}, t('location.title')),
        el('p', { style: 'font-weight:600' }, picked.label),
        el('button', {
          class: 'btn btn--full',
          onclick: async () => {
            try {
              await api('/v1/users/me/location', {
                method: 'PUT', body: { lat: picked.lat, lng: picked.lng }
              });
            } catch { /* location cache is still useful client-side even if the save fails */ }
            setLocation(picked);
            rerenderCurrent();
          }
        }, t('location.confirm')),
        el('button', { class: 'btn btn--secondary btn--full', style: 'margin-top:8px', onclick: render }, t('common.cancel'))
      ])
    ]);
    container.appendChild(wrap);
    applyStaticTranslations(container);
  }

  render();
}
