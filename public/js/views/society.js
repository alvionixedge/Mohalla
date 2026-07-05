import { api } from '../api.js';
import { state } from '../state.js';
import { getCurrentPosition, formatDistance } from '../geo.js';
import { t, applyStaticTranslations } from '../i18n.js';
import { showToast, el, openModal, closeModal } from '../ui.js';

let activeTab = 'nearby'; // nearby | mine

export async function renderSocietyView(container) {
  const wrap = el('div', {}, [
    el('div', { class: 'tabs' }, [
      el('div', { class: `tab${activeTab === 'nearby' ? ' is-active' : ''}`, onclick: () => switchTab('nearby') }, 'Nearby'),
      el('div', { class: `tab${activeTab === 'mine' ? ' is-active' : ''}`, onclick: () => switchTab('mine') }, 'My societies')
    ]),
    el('button', { class: 'btn btn--secondary btn--full', style: 'margin-bottom:12px', 'data-i18n': 'society.create', onclick: openCreateForm }, t('society.create')),
    el('div', { id: 'societyList' })
  ]);
  container.appendChild(wrap);
  await loadList();

  function switchTab(tab) {
    activeTab = tab;
    container.innerHTML = '';
    renderSocietyView(container);
  }
}

async function loadList() {
  const listEl = document.getElementById('societyList');
  if (!listEl) return;
  listEl.innerHTML = `<div class="spinner">${t('common.loading')}</div>`;
  try {
    if (activeTab === 'nearby') {
      const { lat, lng } = state.location;
      const { items } = await api(`/v1/societies?lat=${lat}&lng=${lng}&radius_m=8000`, { auth: false });
      listEl.innerHTML = '';
      if (!items.length) listEl.appendChild(el('div', { class: 'empty-state' }, t('society.empty')));
      items.forEach((s) => listEl.appendChild(renderNearbyCard(s)));
    } else {
      const { items } = await api('/v1/societies/mine');
      listEl.innerHTML = '';
      if (!items.length) listEl.appendChild(el('div', { class: 'empty-state' }, t('society.empty')));
      items.forEach((s) => listEl.appendChild(renderMineCard(s)));
    }
  } catch (err) {
    listEl.innerHTML = '';
    listEl.appendChild(el('div', { class: 'empty-state' }, err.message || t('common.error')));
  }
  applyStaticTranslations(listEl);
}

function renderNearbyCard(s) {
  return el('div', { class: 'card society-card' }, [
    el('div', {}, [
      el('div', { style: 'font-weight:700' }, s.name),
      el('div', { class: 'pill-row' }, [
        s.locality ? el('span', { class: 'pill' }, s.locality) : null,
        s.distance_m != null ? el('span', { class: 'pill' }, formatDistance(s.distance_m, t)) : null
      ])
    ]),
    el('button', { class: 'btn btn--sm', onclick: () => openJoinFlow(s) }, 'Join')
  ]);
}

function renderMineCard(s) {
  const canManage = ['admin', 'committee'].includes(s.role);
  return el('div', { class: 'card society-card' }, [
    el('div', {}, [
      el('div', { style: 'font-weight:700' }, s.name),
      el('div', { class: 'pill-row' }, [el('span', { class: 'pill' }, s.role)])
    ]),
    canManage ? el('button', { class: 'btn btn--sm btn--secondary', onclick: () => openAdminPanel(s) }, 'Manage') : null
  ]);
}

function openCreateForm() {
  const nameInput = el('input', { class: 'input', placeholder: t('society.create.name') });
  const localityInput = el('input', { class: 'input', placeholder: t('society.create.locality') });
  const radiusInput = el('input', { class: 'input', type: 'number', value: '150', placeholder: t('society.create.radius') });

  const body = el('div', {}, [
    el('div', { class: 'field' }, [el('label', {}, t('society.create.name')), nameInput]),
    el('div', { class: 'field' }, [el('label', {}, t('society.create.locality')), localityInput]),
    el('div', { class: 'field' }, [el('label', {}, t('society.create.radius')), radiusInput]),
    el('button', {
      class: 'btn btn--full',
      onclick: async (e) => {
        if (!nameInput.value.trim()) { showToast(t('society.create.name'), { type: 'error' }); return; }
        if (!state.location) { showToast(t('location.title'), { type: 'error' }); return; }
        e.currentTarget.disabled = true;
        try {
          await api('/v1/societies', {
            method: 'POST',
            body: {
              name: nameInput.value.trim(),
              locality: localityInput.value.trim(),
              fence_radius_m: parseInt(radiusInput.value, 10) || 150,
              lat: state.location.lat,
              lng: state.location.lng
            }
          });
          closeModal();
          showToast('Society created');
          activeTab = 'mine';
          document.getElementById('societyList') && loadList();
        } catch (err) {
          showToast(err.message || t('common.error'), { type: 'error' });
        } finally {
          e.currentTarget.disabled = false;
        }
      }
    }, t('society.create.submit'))
  ]);
  openModal(t('society.create'), body);
  applyStaticTranslations(document.getElementById('modalRoot'));
}

function openJoinFlow(society) {
  const methodsWrap = el('div', { class: 'verify-methods' }, [
    el('div', { class: 'verify-method-card', onclick: () => showGeofenceStep(society) }, [
      el('h4', {}, t('society.method.geofence.title')),
      el('p', {}, t('society.method.geofence.desc'))
    ]),
    el('div', { class: 'verify-method-card', onclick: () => showDocumentStep(society) }, [
      el('h4', {}, t('society.method.document.title')),
      el('p', {}, t('society.method.document.desc'))
    ]),
    el('div', { class: 'verify-method-card', onclick: () => showInviteStep(society) }, [
      el('h4', {}, t('society.method.invite.title')),
      el('p', {}, t('society.method.invite.desc'))
    ])
  ]);
  openModal(society.name, methodsWrap);
  applyStaticTranslations(document.getElementById('modalRoot'));
}

function flatNumberField() {
  return el('input', { class: 'input', id: 'flatNumberInput', placeholder: t('society.member.flatNumber'), style: 'margin-top:10px' });
}

function showGeofenceStep(society) {
  const flatInput = flatNumberField();
  const status = el('div', { class: 'spinner' }, '');
  const body = el('div', {}, [
    el('p', {}, t('society.method.geofence.desc')),
    flatInput,
    el('button', {
      class: 'btn btn--full', style: 'margin-top:10px',
      onclick: async (e) => {
        e.currentTarget.disabled = true;
        status.textContent = t('society.join.geofenceSubmitting');
        try {
          const pos = await getCurrentPosition();
          await api(`/v1/societies/${society.id}/join/geo-fence`, {
            method: 'POST', body: { lat: pos.lat, lng: pos.lng, flat_number: flatInput.value.trim() }
          });
          status.textContent = t('society.join.geofenceSubmitted');
        } catch (err) {
          status.textContent = err.message || t('common.error');
        } finally {
          e.currentTarget.disabled = false;
        }
      }
    }, t('society.method.geofence.title')),
    status
  ]);
  openModal(society.name, body);
  applyStaticTranslations(document.getElementById('modalRoot'));
}

function showDocumentStep(society) {
  const fileInput = el('input', { type: 'file', accept: 'image/*,application/pdf', id: 'docFileInput' });
  const flatInput = flatNumberField();
  const status = el('div', { class: 'spinner' }, '');
  const body = el('div', {}, [
    el('p', {}, t('society.method.document.desc')),
    el('div', { class: 'field' }, [el('label', {}, t('society.join.documentUpload')), fileInput]),
    flatInput,
    el('button', {
      class: 'btn btn--full', style: 'margin-top:10px',
      onclick: async (e) => {
        const file = fileInput.files[0];
        if (!file) { showToast(t('society.join.documentUpload'), { type: 'error' }); return; }
        e.currentTarget.disabled = true;
        status.textContent = t('common.loading');
        try {
          const form = new FormData();
          form.append('file', file);
          form.append('flat_number', flatInput.value.trim());
          await api(`/v1/societies/${society.id}/verify/document`, { method: 'POST', body: form, isForm: true });
          status.textContent = t('society.join.documentSubmitted');
        } catch (err) {
          status.textContent = err.message || t('common.error');
        } finally {
          e.currentTarget.disabled = false;
        }
      }
    }, t('society.join.documentSubmit')),
    status
  ]);
  openModal(society.name, body);
  applyStaticTranslations(document.getElementById('modalRoot'));
}

function showInviteStep(society) {
  const codeInput = el('input', { class: 'input', placeholder: t('society.join.inviteLabel') });
  const flatInput = flatNumberField();
  const status = el('div', { class: 'spinner' }, '');
  const body = el('div', {}, [
    el('div', { class: 'field' }, [el('label', {}, t('society.join.inviteLabel')), codeInput]),
    flatInput,
    el('button', {
      class: 'btn btn--full', style: 'margin-top:10px',
      onclick: async (e) => {
        if (!codeInput.value.trim()) return;
        e.currentTarget.disabled = true;
        try {
          await api('/v1/societies/join', {
            method: 'POST', body: { invite_token: codeInput.value.trim(), flat_number: flatInput.value.trim() }
          });
          status.textContent = t('society.join.inviteSuccess');
        } catch (err) {
          status.textContent = err.message || t('common.error');
        } finally {
          e.currentTarget.disabled = false;
        }
      }
    }, t('society.join.inviteSubmit')),
    status
  ]);
  openModal(society.name, body);
  applyStaticTranslations(document.getElementById('modalRoot'));
}

async function openAdminPanel(society) {
  const membersEl = el('div', { id: 'adminMembers' }, t('common.loading'));
  const docsEl = el('div', { id: 'adminDocs' }, t('common.loading'));
  const inviteMaxUses = el('input', { class: 'input', type: 'number', value: '10' });
  const inviteExpiry = el('input', { class: 'input', type: 'number', value: '168' });
  const inviteResult = el('div', {});

  const body = el('div', {}, [
    el('div', { class: 'section-title' }, t('society.admin.pendingMembers')),
    membersEl,
    el('div', { class: 'section-title' }, t('society.admin.pendingDocs')),
    docsEl,
    el('div', { class: 'section-title' }, t('society.admin.generateInvite')),
    el('div', { class: 'field' }, [el('label', {}, t('society.admin.inviteMaxUses')), inviteMaxUses]),
    el('div', { class: 'field' }, [el('label', {}, t('society.admin.inviteExpiry')), inviteExpiry]),
    el('button', {
      class: 'btn btn--full',
      onclick: async (e) => {
        e.currentTarget.disabled = true;
        try {
          const result = await api(`/v1/societies/${society.id}/invites`, {
            method: 'POST',
            body: { max_uses: parseInt(inviteMaxUses.value, 10), expires_in_hours: parseInt(inviteExpiry.value, 10) }
          });
          inviteResult.textContent = `${t('society.admin.inviteGenerated')}: ${result.token}`;
        } catch (err) {
          inviteResult.textContent = err.message || t('common.error');
        } finally {
          e.currentTarget.disabled = false;
        }
      }
    }, t('society.admin.generateInvite')),
    inviteResult
  ]);
  openModal(society.name, body);
  applyStaticTranslations(document.getElementById('modalRoot'));

  try {
    const { items } = await api(`/v1/societies/${society.id}/members?status=pending`);
    membersEl.innerHTML = '';
    if (!items.length) membersEl.appendChild(el('div', { class: 'empty-state' }, '—'));
    items.forEach((m) => {
      const row = el('div', { class: 'member-row' }, [
        el('div', {}, [
          el('div', { style: 'font-weight:600' }, m.display_name),
          el('div', { class: 'pill-row' }, [el('span', { class: 'pill' }, m.verified_via), m.flat_number ? el('span', { class: 'pill' }, m.flat_number) : null])
        ]),
        el('div', { style: 'display:flex;gap:6px' }, [
          el('button', { class: 'btn btn--sm', onclick: () => review(m.user_id, 'approved', row) }, t('society.admin.approve')),
          el('button', { class: 'btn btn--sm btn--danger', onclick: () => review(m.user_id, 'rejected', row) }, t('society.admin.reject'))
        ])
      ]);
      membersEl.appendChild(row);
    });
  } catch (err) {
    membersEl.innerHTML = '';
    membersEl.appendChild(el('div', { class: 'empty-state' }, err.message || t('common.error')));
  }

  async function review(userId, decision, row) {
    try {
      await api(`/v1/societies/${society.id}/members/${userId}/review`, { method: 'POST', body: { decision } });
      row.remove();
    } catch (err) {
      showToast(err.message || t('common.error'), { type: 'error' });
    }
  }

  try {
    const { items } = await api(`/v1/societies/${society.id}/verification-docs?status=pending`);
    docsEl.innerHTML = '';
    if (!items.length) docsEl.appendChild(el('div', { class: 'empty-state' }, '—'));
    items.forEach((d) => {
      const row = el('div', { class: 'doc-row' }, [
        el('div', {}, [
          el('div', { style: 'font-weight:600' }, d.display_name),
          el('a', { href: d.doc_signed_url, target: '_blank', style: 'font-size:12px;color:var(--tech-blue)' }, 'View document')
        ]),
        el('div', { style: 'display:flex;gap:6px' }, [
          el('button', { class: 'btn btn--sm', onclick: () => reviewDoc(d.id, 'approved', row) }, t('society.admin.approve')),
          el('button', { class: 'btn btn--sm btn--danger', onclick: () => reviewDoc(d.id, 'rejected', row) }, t('society.admin.reject'))
        ])
      ]);
      docsEl.appendChild(row);
    });
  } catch (err) {
    docsEl.innerHTML = '';
    docsEl.appendChild(el('div', { class: 'empty-state' }, err.message || t('common.error')));
  }

  async function reviewDoc(docId, decision, row) {
    try {
      await api(`/v1/societies/${society.id}/verification-docs/${docId}/review`, { method: 'POST', body: { decision } });
      row.remove();
    } catch (err) {
      showToast(err.message || t('common.error'), { type: 'error' });
    }
  }
}
