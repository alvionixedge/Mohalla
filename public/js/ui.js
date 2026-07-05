const modalRoot = document.getElementById('modalRoot');
const toastRoot = document.getElementById('toastRoot');

export function openModal(titleText, bodyNode, { onClose } = {}) {
  modalRoot.innerHTML = '';
  const modal = document.createElement('div');
  modal.className = 'modal';
  modal.innerHTML = `
    <div class="modal__header">
      <div class="modal__title"></div>
      <button class="modal__close" aria-label="Close">✕</button>
    </div>
    <div class="modal__body"></div>
  `;
  modal.querySelector('.modal__title').textContent = titleText;
  modal.querySelector('.modal__body').appendChild(bodyNode);
  modal.querySelector('.modal__close').addEventListener('click', close);

  modalRoot.appendChild(modal);
  modalRoot.hidden = false;
  modalRoot.addEventListener('click', backdropClick);

  function backdropClick(e) {
    if (e.target === modalRoot) close();
  }
  function close() {
    modalRoot.hidden = true;
    modalRoot.innerHTML = '';
    modalRoot.removeEventListener('click', backdropClick);
    if (onClose) onClose();
  }
  return { close };
}

export function closeModal() {
  modalRoot.hidden = true;
  modalRoot.innerHTML = '';
}

export function showToast(message, { type = 'info', duration = 3200 } = {}) {
  const el = document.createElement('div');
  el.className = `toast${type === 'error' ? ' toast--error' : ''}`;
  el.textContent = message;
  toastRoot.appendChild(el);
  setTimeout(() => el.remove(), duration);
}

export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null) node.setAttribute(k, v);
  }
  for (const child of [].concat(children)) {
    if (child == null) continue;
    node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}
