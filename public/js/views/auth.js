import { api, ApiError } from '../api.js';
import { setSession } from '../state.js';
import { t, applyStaticTranslations } from '../i18n.js';
import { showToast, el } from '../ui.js';
import { rerenderCurrent } from '../router.js';

export function renderAuthView(container) {
  let step = 'phone'; // phone -> otp
  let phone = '';
  let demoCode = null;

  function renderPhoneStep() {
    container.innerHTML = '';
    const wrap = el('div', { class: 'auth-screen' }, [
      el('img', { class: 'auth-screen__logo', src: '/logo.svg', alt: 'Mohalla Connect' }),
      el('div', { class: 'card' }, [
        el('h1', {}, t('auth.title')),
        el('p', {}, t('auth.subtitle')),
        el('div', { class: 'field' }, [
          el('label', {}, t('auth.phoneLabel')),
          (() => {
            const input = el('input', { class: 'input', type: 'tel', id: 'phoneInput', placeholder: t('auth.phonePlaceholder') });
            input.value = phone;
            return input;
          })()
        ]),
        el('button', {
          class: 'btn btn--full', id: 'sendOtpBtn',
          onclick: async () => {
            const input = document.getElementById('phoneInput');
            phone = input.value.trim();
            const btn = document.getElementById('sendOtpBtn');
            btn.disabled = true;
            try {
              const result = await api('/v1/auth/otp/request', { method: 'POST', body: { phone }, auth: false });
              demoCode = result.demoCode || null;
              step = 'otp';
              renderOtpStep();
            } catch (err) {
              showToast(err.message || t('common.error'), { type: 'error' });
            } finally {
              btn.disabled = false;
            }
          }
        }, t('auth.sendOtp'))
      ])
    ]);
    container.appendChild(wrap);
  }

  function renderOtpStep() {
    container.innerHTML = '';
    const wrap = el('div', { class: 'auth-screen' }, [
      el('img', { class: 'auth-screen__logo', src: '/logo.svg', alt: 'Mohalla Connect' }),
      el('div', { class: 'card' }, [
        el('h1', {}, t('auth.title')),
        el('p', {}, t('auth.otpSentTo', { phone })),
        demoCode ? el('p', { style: 'color:#F97316;font-weight:600' }, t('auth.demoModeNotice')) : null,
        el('div', { class: 'field' }, [
          el('label', {}, t('auth.otpLabel')),
          el('input', { class: 'input', id: 'otpInput', inputmode: 'numeric', maxlength: '6', placeholder: '••••••', value: demoCode || '' })
        ]),
        el('div', { class: 'field' }, [
          el('label', {}, t('auth.nameLabel')),
          el('input', { class: 'input', id: 'nameInput', placeholder: t('auth.namePlaceholder') })
        ]),
        el('button', {
          class: 'btn btn--full', id: 'verifyBtn',
          onclick: async () => {
            const code = document.getElementById('otpInput').value.trim();
            const display_name = document.getElementById('nameInput').value.trim();
            const btn = document.getElementById('verifyBtn');
            btn.disabled = true;
            try {
              const session = await api('/v1/auth/otp/verify', {
                method: 'POST', body: { phone, code, display_name }, auth: false
              });
              setSession(session);
              showToast(`Welcome, ${session.user.display_name}!`);
              rerenderCurrent();
            } catch (err) {
              showToast(err.message || t('common.error'), { type: 'error' });
            } finally {
              btn.disabled = false;
            }
          }
        }, t('auth.verify')),
        el('button', {
          class: 'btn btn--secondary btn--full', style: 'margin-top:8px',
          onclick: () => { step = 'phone'; renderPhoneStep(); }
        }, t('auth.changeNumber'))
      ])
    ]);
    container.appendChild(wrap);
  }

  step === 'phone' ? renderPhoneStep() : renderOtpStep();
  applyStaticTranslations(container);
}
