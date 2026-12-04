// ポップオーバー・メニュー・モーダル・確認
import { h, clamp } from '../util.js';
import { icon } from './icons.js';

let openPop = null;
export function closePop() { if (openPop) { const p = openPop; openPop = null; p.close(); } }

export function popover(anchor, content, { cls = '', onClose, placement = 'bottom' } = {}) {
  closePop();
  const el = h('div', { class: 'pop ' + cls, role: 'dialog' }, content);
  document.body.append(el);
  const place = () => {
    const r = anchor.getBoundingClientRect();
    const w = el.offsetWidth, ht = el.offsetHeight;
    let left = clamp(r.left, 8, innerWidth - w - 8);
    let top = placement === 'top' ? r.top - ht - 8 : r.bottom + 8;
    if (top + ht > innerHeight - 8) top = Math.max(8, r.top - ht - 8);
    if (top < 8) top = 8;
    el.style.left = left + 'px';
    el.style.top = top + 'px';
  };
  place();
  requestAnimationFrame(() => el.classList.add('in'));
  const onDown = (e) => { if (!el.contains(e.target) && !anchor.contains(e.target)) closePop(); };
  const onKey = (e) => { if (e.key === 'Escape') { closePop(); anchor.focus?.(); } };
  setTimeout(() => { document.addEventListener('pointerdown', onDown, true); document.addEventListener('keydown', onKey, true); }, 0);
  window.addEventListener('resize', closePop, { once: true });
  const api = {
    el,
    close() {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
      el.classList.remove('in');
      setTimeout(() => el.remove(), 160);
      onClose && onClose();
    },
  };
  openPop = api;
  const first = el.querySelector('button, input, select, [tabindex]');
  first && setTimeout(() => first.focus({ preventScroll: true }), 30);
  return api;
}

export function menu(anchor, items) {
  const list = h('div', { class: 'menu', role: 'menu' }, items.filter(Boolean).map((it) =>
    it === '-' ? h('div', { class: 'menu-sep', role: 'separator' }) :
      h('button', { class: 'menu-item' + (it.danger ? ' is-danger' : '') + (it.active ? ' is-active' : ''), role: 'menuitem', type: 'button', onclick: () => { closePop(); it.onClick && it.onClick(); } },
        it.icon ? h('span', { class: 'menu-ico', html: icon(it.icon) }) : null,
        h('span', { class: 'menu-label' }, it.label),
        it.hint ? h('span', { class: 'menu-hint' }, it.hint) : null)));
  list.addEventListener('keydown', (e) => {
    const btns = [...list.querySelectorAll('.menu-item')];
    const i = btns.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); btns[(i + 1) % btns.length].focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); btns[(i - 1 + btns.length) % btns.length].focus(); }
  });
  return popover(anchor, list, { cls: 'pop--menu' });
}

export function modal({ title, body, actions = [], cls = '', onClose }) {
  const dlg = h('dialog', { class: 'modal ' + cls, 'aria-label': title });
  const close = (v) => { dlg.close(v || ''); };
  const head = h('header', { class: 'modal-head' },
    h('h2', { class: 'modal-title' }, title),
    h('button', { class: 'ibtn', type: 'button', 'aria-label': '閉じる', html: icon('close'), onclick: () => close() }));
  const foot = actions.length ? h('footer', { class: 'modal-foot' }, actions.map((a) =>
    h('button', { class: 'btn ' + (a.primary ? 'btn--gold' : a.danger ? 'btn--danger' : ''), type: 'button', onclick: () => { const r = a.onClick ? a.onClick() : undefined; if (r !== false) close(a.value); } }, a.label))) : null;
  dlg.append(h('div', { class: 'modal-plate' }, head, h('div', { class: 'modal-body' }, body), foot));
  document.body.append(dlg);
  dlg.addEventListener('close', () => { onClose && onClose(dlg.returnValue); setTimeout(() => dlg.remove(), 50); });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); });
  dlg.showModal();
  return { el: dlg, close };
}

export function confirmBox(message, { ok = 'はい', cancel = 'やめる', danger = false, title = '確認' } = {}) {
  return new Promise((res) => {
    let val = false;
    modal({
      title, body: h('p', { class: 'modal-text' }, message),
      actions: [{ label: cancel, onClick: () => { val = false; } }, { label: ok, primary: !danger, danger, onClick: () => { val = true; } }],
      onClose: () => res(val),
    });
  });
}

export function promptBox(title, value = '', { ok = '決定', placeholder = '' } = {}) {
  return new Promise((res) => {
    let val = null;
    const input = h('input', { class: 'field', type: 'text', value, placeholder, 'aria-label': title, maxlength: '60' });
    const m = modal({
      title, body: h('label', { class: 'field-wrap' }, input),
      actions: [{ label: 'やめる' }, { label: ok, primary: true, onClick: () => { val = input.value.trim(); } }],
      onClose: () => res(val),
    });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { val = input.value.trim(); m.close(); } });
    setTimeout(() => { input.focus(); input.select(); }, 40);
  });
}
