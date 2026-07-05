import { api } from '../api.js';
import { state } from '../state.js';
import { t, getLanguage, applyStaticTranslations } from '../i18n.js';
import { showToast, el, openModal, closeModal } from '../ui.js';
import { formatDistance, formatRelativeTime } from '../geo.js';

const RADIUS_OPTIONS = [1000, 3000, 5000, 10000];
let currentRadius = 3000;

const TYPE_LABELS = { update: 'type.update', alert: 'type.alert', activity_partner: 'type.activity_partner', recommendation: 'type.recommendation', lost_found: 'type.lost_found' };

export async function renderFeedView(container) {
  const wrap = el('div', {}, [
    el('div', { class: 'tabs', id: 'radiusTabs' }),
    el('div', { id: 'feedList' }),
    el('button', { class: 'btn btn--secondary btn--full', id: 'loadMoreBtn', hidden: true }, t('feed.loadMore'))
  ]);
  container.appendChild(wrap);

  renderRadiusTabs();
  await loadFeed();
}

function renderRadiusTabs() {
  const tabsEl = document.getElementById('radiusTabs');
  tabsEl.innerHTML = '';
  RADIUS_OPTIONS.forEach((r) => {
    const tab = el('div', {
      class: `tab${r === currentRadius ? ' is-active' : ''}`,
      onclick: async () => { currentRadius = r; renderRadiusTabs(); await loadFeed(); }
    }, r >= 1000 ? `${r / 1000}km` : `${r}m`);
    tabsEl.appendChild(tab);
  });
}

let nextCursor = null;

async function loadFeed(append = false) {
  const listEl = document.getElementById('feedList');
  const loadMoreBtn = document.getElementById('loadMoreBtn');
  if (!append) {
    listEl.innerHTML = `<div class="spinner">${t('feed.loading')}</div>`;
  }
  const { lat, lng } = state.location;
  const params = new URLSearchParams({ lat, lng, radius_m: currentRadius, lang: getLanguage() });
  if (append && nextCursor) params.set('cursor', nextCursor);

  try {
    const result = await api(`/v1/feed?${params.toString()}`, { auth: Boolean(state.session) });
    nextCursor = result.next_cursor;
    if (!append) listEl.innerHTML = '';
    if (!append && result.items.length === 0) {
      listEl.appendChild(el('div', { class: 'empty-state' }, t('feed.empty')));
    }
    result.items.forEach((post) => listEl.appendChild(renderPostCard(post)));
    loadMoreBtn.hidden = !nextCursor;
    loadMoreBtn.onclick = () => loadFeed(true);
  } catch (err) {
    listEl.innerHTML = '';
    listEl.appendChild(el('div', { class: 'empty-state' }, err.message || t('common.error')));
  }
  applyStaticTranslations(listEl);
}

function renderPostCard(post) {
  const card = el('div', { class: 'card post', 'data-post-id': post.id }, [
    el('div', { class: 'post__header' }, [
      el('img', { class: 'avatar avatar--sm', src: post.author.avatar_url || '/img/avatar-placeholder.svg', alt: '' }),
      el('div', {}, [
        el('div', { class: 'post__author' }, post.author.display_name),
        el('div', { class: 'post__meta' }, `${formatRelativeTime(post.created_at)} · ${post.distance_m != null ? formatDistance(post.distance_m, t) + ' ' : ''}`.trim())
      ]),
      el('span', { class: `post__type-badge${post.type === 'alert' ? ' post__type-badge--alert' : ''}`, 'data-i18n': TYPE_LABELS[post.type] }, t(TYPE_LABELS[post.type]))
    ]),
    post.body ? el('div', { class: 'post__body' }, post.body) : null,
    post.media_urls?.length ? el('div', { class: 'post__media' }, post.media_urls.map((u) => el('img', { src: u, alt: '' }))) : null,
    el('div', { class: 'post__actions' }, [
      el('button', {
        class: post.liked ? 'is-liked' : '',
        onclick: async (e) => {
          const btn = e.currentTarget;
          const liked = btn.classList.contains('is-liked');
          try {
            await api(`/v1/posts/${post.id}/like`, { method: liked ? 'DELETE' : 'POST' });
            btn.classList.toggle('is-liked');
          } catch {
            showToast(t('common.error'), { type: 'error' });
          }
        }
      }, `❤ ${post.like_count}`),
      el('button', { onclick: () => openComments(post) }, `💬 ${post.comment_count}`)
    ])
  ]);
  return card;
}

async function openComments(post) {
  const body = el('div', {}, [
    el('div', { id: 'commentsList' }, t('common.loading')),
    el('div', { class: 'field', style: 'display:flex;gap:8px;margin-top:12px' }, [
      el('input', { class: 'input', id: 'commentInput', placeholder: t('comments.placeholder') }),
      el('button', {
        class: 'btn', onclick: async () => {
          const input = document.getElementById('commentInput');
          if (!input.value.trim()) return;
          try {
            await api(`/v1/posts/${post.id}/comments`, { method: 'POST', body: { body: input.value.trim() } });
            input.value = '';
            await loadComments(post.id);
          } catch {
            showToast(t('common.error'), { type: 'error' });
          }
        }
      }, t('comments.send'))
    ])
  ]);
  openModal(t('comments.title'), body);
  await loadComments(post.id);
}

async function loadComments(postId) {
  const listEl = document.getElementById('commentsList');
  if (!listEl) return;
  try {
    const { items } = await api(`/v1/posts/${postId}/comments`, { auth: false });
    listEl.innerHTML = '';
    if (!items.length) {
      listEl.appendChild(el('div', { class: 'empty-state' }, t('comments.empty')));
    }
    items.forEach((c) => {
      listEl.appendChild(el('div', { style: 'padding:8px 0;border-bottom:1px solid var(--border)' }, [
        el('div', { style: 'font-weight:600;font-size:13px' }, c.author_name),
        el('div', { style: 'font-size:13px' }, c.body)
      ]));
    });
  } catch {
    listEl.innerHTML = '';
    listEl.appendChild(el('div', { class: 'empty-state' }, t('common.error')));
  }
}

export function refreshFeed() {
  return loadFeed(false);
}
