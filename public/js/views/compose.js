import { api } from '../api.js';
import { state } from '../state.js';
import { t, applyStaticTranslations } from '../i18n.js';
import { showToast, el, openModal, closeModal } from '../ui.js';
import { refreshFeed } from './feed.js';

const TYPES = ['update', 'alert', 'activity_partner', 'recommendation', 'lost_found'];
const TYPE_LABELS = { update: 'type.update', alert: 'type.alert', activity_partner: 'type.activity_partner', recommendation: 'type.recommendation', lost_found: 'type.lost_found' };

export async function openComposer() {
  if (!state.location) {
    showToast(t('location.title'), { type: 'error' });
    return;
  }

  let selectedType = 'update';
  let selectedVisibility = 'public_radius';
  let mediaUrls = [];
  let mySocieties = [];
  try {
    const res = await api('/v1/societies/mine');
    mySocieties = res.items;
  } catch { /* not fatal — society posting option just won't be offered */ }

  const typeRow = el('div', { class: 'type-chip-row', id: 'typeRow' });
  TYPES.forEach((type) => {
    const chip = el('div', {
      class: `type-chip${type === selectedType ? ' is-active' : ''}`,
      'data-i18n': TYPE_LABELS[type],
      onclick: () => {
        selectedType = type;
        typeRow.querySelectorAll('.type-chip').forEach((c) => c.classList.remove('is-active'));
        chip.classList.add('is-active');
      }
    }, t(TYPE_LABELS[type]));
    typeRow.appendChild(chip);
  });

  const visibilitySelect = el('select', { class: 'input', id: 'visibilitySelect' }, [
    el('option', { value: 'public_radius' }, t('compose.visibility.public')),
    ...(mySocieties.length ? [el('option', { value: 'society_only' }, t('compose.visibility.society'))] : [])
  ]);

  const societySelect = el('select', { class: 'input', id: 'societySelect', hidden: mySocieties.length === 0 },
    mySocieties.map((s) => el('option', { value: s.id }, s.name)));

  visibilitySelect.addEventListener('change', () => {
    societySelect.hidden = visibilitySelect.value !== 'society_only';
  });

  const bodyTextarea = el('textarea', { class: 'input', id: 'composeBody', rows: '4', placeholder: t('compose.bodyPlaceholder') });
  const fileInput = el('input', { type: 'file', accept: 'image/*', id: 'composeFile', hidden: true });
  const photoPreview = el('div', { id: 'photoPreview' });

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    if (!file) return;
    try {
      const { upload_url, public_url } = await api('/v1/media/upload-url', {
        method: 'POST', body: { content_type: file.type, size_bytes: file.size }
      });
      await fetch(upload_url, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file });
      mediaUrls = [public_url];
      photoPreview.innerHTML = '';
      photoPreview.appendChild(el('img', { src: public_url, style: 'max-width:100%;border-radius:8px;margin-top:8px' }));
    } catch {
      showToast(t('common.error'), { type: 'error' });
    }
  });

  const body = el('div', {}, [
    el('div', { class: 'field' }, [el('label', {}, t('compose.typeLabel')), typeRow]),
    el('div', { class: 'field' }, [el('label', {}, t('compose.visibilityLabel')), visibilitySelect, societySelect]),
    el('div', { class: 'field' }, [bodyTextarea]),
    el('div', { class: 'field' }, [
      el('button', { class: 'btn btn--secondary btn--sm', type: 'button', onclick: () => fileInput.click() }, t('compose.addPhoto')),
      fileInput, photoPreview
    ]),
    el('button', {
      class: 'btn btn--full', id: 'submitPostBtn',
      onclick: async () => {
        const btn = document.getElementById('submitPostBtn');
        const bodyText = bodyTextarea.value.trim();
        if (!bodyText && !mediaUrls.length) {
          showToast(t('compose.bodyPlaceholder'), { type: 'error' });
          return;
        }
        btn.disabled = true;
        btn.textContent = t('compose.posting');
        try {
          await api('/v1/posts', {
            method: 'POST',
            body: {
              type: selectedType,
              body: bodyText,
              media_urls: mediaUrls,
              lat: state.location.lat,
              lng: state.location.lng,
              visibility: visibilitySelect.value,
              society_id: visibilitySelect.value === 'society_only' ? societySelect.value : undefined
            }
          });
          closeModal();
          showToast('Posted!');
          refreshFeed();
        } catch (err) {
          showToast(err.message || t('common.error'), { type: 'error' });
        } finally {
          btn.disabled = false;
          btn.textContent = t('compose.post');
        }
      }
    }, t('compose.post'))
  ]);

  openModal(t('compose.title'), body);
  applyStaticTranslations(document.getElementById('modalRoot'));
}
