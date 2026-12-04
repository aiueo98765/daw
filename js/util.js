// 共通ユーティリティ
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const uid = (p = 'id') =>
  p + '_' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
export const dbToGain = (db) => (db <= -96 ? 0 : Math.pow(10, db / 20));
export const gainToDb = (g) => (g <= 0.0000158 ? -96 : 20 * Math.log10(g));
export const NOTE_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
export const pc = (m) => ((m % 12) + 12) % 12;
export const midiName = (m) => NOTE_NAMES[pc(m)] + (Math.floor(m / 12) - 1);
export const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  if (props) {
    for (const k in props) {
      const v = props[k];
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k === 'html') el.innerHTML = v;
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    }
  }
  for (const c of kids.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

// 小さなイベントバス
const handlers = new Map();
export const bus = {
  on(ev, fn) {
    if (!handlers.has(ev)) handlers.set(ev, new Set());
    handlers.get(ev).add(fn);
    return () => handlers.get(ev)?.delete(fn);
  },
  emit(ev, ...a) {
    const s = handlers.get(ev);
    if (s) for (const fn of [...s]) {
      try { fn(...a); } catch (e) { console.error('[bus]', ev, e); }
    }
  },
};

export function debounce(fn, ms) {
  let t = 0;
  const d = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  d.flush = (...a) => { clearTimeout(t); fn(...a); };
  return d;
}

export function toast(msg, kind = 'info', ms = 2600) {
  let host = document.getElementById('toasts');
  if (!host) { host = h('div', { id: 'toasts', 'aria-live': 'polite' }); document.body.append(host); }
  const el = h('div', { class: 'toast toast--' + kind, role: kind === 'error' ? 'alert' : 'status' }, msg);
  host.append(el);
  requestAnimationFrame(() => el.classList.add('in'));
  setTimeout(() => { el.classList.remove('in'); setTimeout(() => el.remove(), 400); }, ms);
}

export function fmtTime(sec) {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60), ms = Math.floor((sec * 1000) % 1000);
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0') + '.' + String(ms).padStart(3, '0');
}

export function fmtDate(t) {
  const d = new Date(t);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}

export const isTyping = () => {
  const a = document.activeElement;
  if (!a) return false;
  if (a.tagName === 'TEXTAREA' || a.isContentEditable || a.tagName === 'SELECT') return true;
  if (a.tagName === 'INPUT') return !['range', 'checkbox', 'button', 'radio', 'color', 'file'].includes(a.type);
  return false;
};

// 設定（端末ごと・localStorage）
const SKEY = 'aurum.settings.v1';
const DEF = {
  latency: 'interactive', sampleRate: 0, recOffsetMs: 0, inputId: '', outputId: '', inputCh: 'L',
  monitor: false, inputGainDb: 0, metro: false, countIn: true, metroVol: 0.55, snap: 1, zoom: 34,
  grandQuality: 'high', grandTheme: 'aqua', chordInst: ['piano'], chordVel: 0.78, voiceLead: true,
  lastProject: '', dockH: 260, dock: 'mixer', typing: false, userRigs: [], chordWrite: false, chordLen: 4, midiAuto: false,
};
let cache = null;
export const settings = {
  get(k) { if (!cache) this.load(); return k in cache ? cache[k] : DEF[k]; },
  set(k, v) { if (!cache) this.load(); cache[k] = v; try { localStorage.setItem(SKEY, JSON.stringify(cache)); } catch {} },
  load() { try { cache = { ...DEF, ...JSON.parse(localStorage.getItem(SKEY) || '{}') }; } catch { cache = { ...DEF }; } return cache; },
};

export function downloadBlob(blob, name) {
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

// pointer drag helper: down → move(dx,dy,e) → up
export function dragger(el, { down, move, up, button0 = true } = {}) {
  el.addEventListener('pointerdown', (e) => {
    if (button0 && e.button !== 0) return;
    const r = down ? down(e) : true;
    if (r === false) return;
    const sx = e.clientX, sy = e.clientY;
    el.setPointerCapture(e.pointerId);
    const mv = (ev) => move && move(ev.clientX - sx, ev.clientY - sy, ev);
    const end = (ev) => {
      el.removeEventListener('pointermove', mv);
      el.removeEventListener('pointerup', end);
      el.removeEventListener('pointercancel', end);
      up && up(ev.clientX - sx, ev.clientY - sy, ev);
    };
    el.addEventListener('pointermove', mv);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  });
}
