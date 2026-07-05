import { api } from '../api.js';
import { state, setSession, currentUser } from '../state.js';
import { t, getLanguage, setLanguage, getManifest, applyStaticTranslations } from '../i18n.js';
import { showToast, el } from '../ui.js';
import { navigate } from '../router.js';

export async function renderProfileView(container) {
  const user = currentUser();
  const nameInput = el('input', { class: 'input', value: user?.display_name || '' });
  const bioInput = el('textarea', { class: 'input', rows: '3' }, user?.bio || '');

  const langSelect = el('select', { class: 'input' },
    getManifest().filter((l) => l.status === 'complete').map((l) => el('option', { value: l.code }, l.native)));
  langSelect.value = getLanguage();
  langSelect.addEventListener('change', async () => {
    await setLanguage(langSelect.value);
    try {
      await api('/v1/users/me', { method: 'PATCH', body: { preferred_lang: langSelect.value } });
    } catch { /* language preference save is best-effort */ }
    document.getElementById('langSwitcher').value = langSelect.value;
  });

  const wrap = el('div', {}, [
    el('div', { class: 'card', style: 'text-align:center' }, [
      el('img', { class: 'avatar', src: user?.avatar_url || '/img/avatar-placeholder.svg', style: 'width:72px;height:72px;margin:0 auto 8px' }),
      el('div', { style: 'font-weight:700;font-size:16px' }, user?.display_name),
      el('div', { style: 'color:var(--text-muted);font-size:13px' }, user?.phone)
    ]),
    el('div', { class: 'card' }, [
      el('div', { class: 'field' }, [el('label', {}, t('profile.editName')), nameInput]),
      el('div', { class: 'field' }, [el('label', {}, t('profile.editBio')), bioInput]),
      el('div', { class: 'field' }, [el('label', {}, t('profile.language')), langSelect]),
      el('button', {
        class: 'btn btn--full',
        onclick: async (e) => {
          e.currentTarget.disabled = true;
          try {
            const updated = await api('/v1/users/me', {
              method: 'PATCH', body: { display_name: nameInput.value.trim(), bio: bioInput.value.trim() }
            });
            setSession({ ...state.session, user: updated });
            showToast(t('profile.saved'));
          } catch (err) {
            showToast(err.message || t('common.error'), { type: 'error' });
          } finally {
            e.currentTarget.disabled = false;
          }
        }
      }, t('profile.save'))
    ]),
    el('button', {
      class: 'btn btn--secondary btn--full',
      onclick: async () => {
        try { await api('/v1/auth/logout', { method: 'POST', body: { refresh_token: state.session.refresh_token } }); } catch {}
        setSession(null);
        navigate('feed');
        window.location.reload();
      }
    }, t('profile.logout'))
  ]);
  container.appendChild(wrap);
  applyStaticTranslations(container);
}
