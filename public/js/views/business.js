import { api } from '../api.js';
import { state } from '../state.js';
import { t, applyStaticTranslations } from '../i18n.js';
import { showToast, el, openModal, closeModal } from '../ui.js';
import { formatDistance } from '../geo.js';

const CATEGORIES = ['cafe', 'restaurant', 'salon', 'grocery', 'pharmacy', 'clinic', 'tuition', 'services', 'retail', 'fitness', 'other'];
let activeTab = 'all'; // all | new
let activeCategory = '';

export async function renderBusinessView(container) {
  const wrap = el('div', {}, [
    el('div', { class: 'tabs' }, [
      el('div', { class: `tab${activeTab === 'all' ? ' is-active' : ''}`, 'data-i18n': 'business.tabAll', onclick: () => switchTab('all') }, t('business.tabAll')),
      el('div', { class: `tab${activeTab === 'new' ? ' is-active' : ''}`, 'data-i18n': 'business.tabNew', onclick: () => switchTab('new') }, t('business.tabNew'))
    ]),
    (() => {
      const select = el('select', { class: 'input', id: 'categorySelect', style: 'margin-bottom:12px' }, [
        el('option', { value: '' }, t('business.categoryAll')),
        ...CATEGORIES.map((c) => el('option', { value: c }, c))
      ]);
      select.value = activeCategory;
      select.addEventListener('change', () => { activeCategory = select.value; loadList(); });
      return select;
    })(),
    el('button', { class: 'btn btn--secondary btn--full', style: 'margin-bottom:12px', onclick: openBusinessForm }, t('business.addNew')),
    el('div', { id: 'businessList' })
  ]);
  container.appendChild(wrap);
  await loadList();

  function switchTab(tab) {
    activeTab = tab;
    container.innerHTML = '';
    renderBusinessView(container);
  }
}

async function loadList() {
  const listEl = document.getElementById('businessList');
  if (!listEl) return;
  listEl.innerHTML = `<div class="spinner">${t('common.loading')}</div>`;
  const { lat, lng } = state.location;
  const params = new URLSearchParams({ lat, lng, radius_m: 5000 });
  if (activeCategory) params.set('category', activeCategory);
  if (activeTab === 'new') params.set('new', '1');

  try {
    const { items } = await api(`/v1/businesses?${params.toString()}`, { auth: false });
    listEl.innerHTML = '';
    if (!items.length) {
      listEl.appendChild(el('div', { class: 'empty-state' }, t('business.empty')));
    }
    items.forEach((b) => listEl.appendChild(renderBizCard(b)));
  } catch (err) {
    listEl.innerHTML = '';
    listEl.appendChild(el('div', { class: 'empty-state' }, err.message || t('common.error')));
  }
  applyStaticTranslations(listEl);
}

function renderBizCard(b) {
  return el('div', { class: 'card biz-card' }, [
    el('img', { class: 'biz-card__cover', src: b.cover_url || '/img/avatar-placeholder.svg', alt: '' }),
    el('div', { class: 'biz-card__body' }, [
      el('div', {}, [
        el('span', { class: 'biz-card__name' }, b.name),
        b.is_new ? el('span', { class: 'biz-card__new' }, t('business.newBadge')) : null
      ]),
      el('div', { class: 'pill-row', style: 'margin:4px 0' }, [
        el('span', { class: 'pill' }, b.category),
        b.distance_m != null ? el('span', { class: 'pill' }, formatDistance(b.distance_m, t)) : null
      ]),
      b.description ? el('div', { style: 'font-size:13px;color:var(--text-muted)' }, b.description) : null,
      el('div', { style: 'font-size:12px;margin-top:4px' }, [
        b.phone ? el('a', { href: `tel:${b.phone}`, style: 'margin-right:12px;color:var(--tech-blue)' }, `📞 ${b.phone}`) : null,
        b.whatsapp ? el('a', { href: `https://wa.me/${b.whatsapp.replace(/\D/g, '')}`, target: '_blank', style: 'color:var(--success)' }, `WhatsApp`) : null
      ])
    ])
  ]);
}

function openBusinessForm() {
  const nameInput = el('input', { class: 'input', placeholder: t('business.form.name') });
  const categorySelect = el('select', { class: 'input' }, CATEGORIES.map((c) => el('option', { value: c }, c)));
  const descInput = el('textarea', { class: 'input', rows: '3', placeholder: t('business.form.description') });
  const phoneInput = el('input', { class: 'input', placeholder: t('business.form.phone') });
  const whatsappInput = el('input', { class: 'input', placeholder: t('business.form.whatsapp') });
  const addressInput = el('input', { class: 'input', placeholder: t('business.form.address') });

  const body = el('div', {}, [
    el('div', { class: 'field' }, [el('label', {}, t('business.form.name')), nameInput]),
    el('div', { class: 'field' }, [el('label', {}, t('business.form.category')), categorySelect]),
    el('div', { class: 'field' }, [el('label', {}, t('business.form.description')), descInput]),
    el('div', { class: 'field' }, [el('label', {}, t('business.form.phone')), phoneInput]),
    el('div', { class: 'field' }, [el('label', {}, t('business.form.whatsapp')), whatsappInput]),
    el('div', { class: 'field' }, [el('label', {}, t('business.form.address')), addressInput]),
    el('button', {
      class: 'btn btn--full',
      onclick: async (e) => {
        const btn = e.currentTarget;
        if (!nameInput.value.trim()) { showToast(t('business.form.name'), { type: 'error' }); return; }
        btn.disabled = true;
        try {
          await api('/v1/businesses', {
            method: 'POST',
            body: {
              name: nameInput.value.trim(),
              category: categorySelect.value,
              description: descInput.value.trim(),
              phone: phoneInput.value.trim(),
              whatsapp: whatsappInput.value.trim(),
              address_text: addressInput.value.trim(),
              lat: state.location.lat,
              lng: state.location.lng
            }
          });
          closeModal();
          showToast('Listed!');
          loadList();
        } catch (err) {
          showToast(err.message || t('common.error'), { type: 'error' });
        } finally {
          btn.disabled = false;
        }
      }
    }, t('business.form.submit'))
  ]);
  openModal(t('business.addNew'), body);
  applyStaticTranslations(document.getElementById('modalRoot'));
}
