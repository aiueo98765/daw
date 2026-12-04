// つまみ・フェーダー・トグル。マウス/タッチ/ホイール/キーボードすべてで操作できる。
import { h, clamp, gainToDb } from '../util.js';

const A0 = -135, A1 = 135;
function polar(a, r) {
  const rad = ((a - 90) * Math.PI) / 180;
  return [50 + r * Math.cos(rad), 50 + r * Math.sin(rad)];
}
function arc(a0, a1, r = 45) {
  if (a1 - a0 < 0.5) a1 = a0 + 0.5;
  const [x0, y0] = polar(a0, r), [x1, y1] = polar(a1, r);
  const large = a1 - a0 > 180 ? 1 : 0;
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

export class Knob {
  constructor(o) {
    this.o = Object.assign({ min: 0, max: 10, value: 5, step: 0, curve: 'lin', size: 48, skin: 'chrome', label: '', unit: '', bipolar: false, format: null, onInput: null, onChange: null, onStart: null }, o);
    if (this.o.def == null) this.o.def = this.o.value;
    this.v = this.o.value;
    const { size, skin, label } = this.o;
    this.el = h('div', { class: `knob knob--${skin}`, style: `--ks:${size}px`, role: 'slider', tabindex: '0', 'aria-label': label || 'つまみ', 'aria-valuemin': this.o.min, 'aria-valuemax': this.o.max });
    this.el.innerHTML = `<div class="knob-well"><svg class="knob-ring" viewBox="0 0 100 100" aria-hidden="true"><path class="kr-track" d="${arc(A0, A1)}"/><path class="kr-val"/></svg><div class="knob-body"><div class="knob-cap"><i class="knob-ptr"></i></div></div></div>${label ? `<div class="knob-label">${label}</div>` : ''}<output class="knob-val"></output>`;
    this.cap = this.el.querySelector('.knob-cap');
    this.arcEl = this.el.querySelector('.kr-val');
    this.out = this.el.querySelector('.knob-val');
    this.bind();
    this.render();
  }
  norm(v) {
    const { min, max, curve } = this.o;
    if (curve === 'log') return Math.log(v / min) / Math.log(max / min);
    return (v - min) / (max - min);
  }
  denorm(t) {
    const { min, max, curve, step } = this.o;
    let v = curve === 'log' ? min * Math.pow(max / min, t) : min + (max - min) * t;
    if (step) v = Math.round(v / step) * step;
    return clamp(v, Math.min(min, max), Math.max(min, max));
  }
  fmt(v) {
    if (this.o.format) return this.o.format(v);
    const a = Math.abs(v);
    const s = a >= 100 ? v.toFixed(0) : a >= 10 ? v.toFixed(1) : v.toFixed(2);
    return s + (this.o.unit ? ' ' + this.o.unit : '');
  }
  set(v, emit = false) {
    v = clamp(v, Math.min(this.o.min, this.o.max), Math.max(this.o.min, this.o.max));
    if (v === this.v && !emit) return;
    this.v = v;
    this.render();
    if (emit && this.o.onInput) this.o.onInput(v);
  }
  render() {
    const t = clamp(this.norm(this.v), 0, 1);
    const a = A0 + (A1 - A0) * t;
    this.cap.style.transform = `rotate(${a}deg)`;
    if (this.o.bipolar) {
      const mid = A0 + (A1 - A0) * clamp(this.norm(0), 0, 1); // 0 の位置から弧を描く（左右非対称の範囲でも）
      this.arcEl.setAttribute('d', a >= mid ? arc(mid, a) : arc(a, mid));
    } else this.arcEl.setAttribute('d', arc(A0, a));
    const txt = this.fmt(this.v);
    this.out.textContent = txt;
    this.el.setAttribute('aria-valuenow', String(+this.v.toFixed(3)));
    this.el.setAttribute('aria-valuetext', txt);
  }
  bind() {
    const el = this.el;
    let sy = 0, sx = 0, st = 0, moved = false;
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      el.focus({ preventScroll: true });
      el.setPointerCapture(e.pointerId);
      sy = e.clientY; sx = e.clientX; st = this.norm(this.v); moved = false;
      el.classList.add('is-active');
      this.o.onStart && this.o.onStart();
    });
    el.addEventListener('pointermove', (e) => {
      if (!el.hasPointerCapture(e.pointerId)) return;
      const range = e.shiftKey ? 900 : 220;
      const d = (sy - e.clientY + (e.clientX - sx) * 0.5) / range;
      if (Math.abs(d) > 0.002) moved = true;
      this.set(this.denorm(clamp(st + d, 0, 1)), true);
    });
    const end = (e) => {
      if (!el.hasPointerCapture(e.pointerId)) return;
      el.releasePointerCapture(e.pointerId);
      el.classList.remove('is-active');
      if (moved && this.o.onChange) this.o.onChange(this.v);
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('dblclick', () => {
      this.o.onStart && this.o.onStart();
      this.set(this.o.def, true);
      this.o.onChange && this.o.onChange(this.v);
    });
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (!this._wheelT) this.o.onStart && this.o.onStart();
      clearTimeout(this._wheelT);
      this._wheelT = setTimeout(() => { this._wheelT = 0; this.o.onChange && this.o.onChange(this.v); }, 350);
      const t = clamp(this.norm(this.v) - Math.sign(e.deltaY) * (e.shiftKey ? 0.005 : 0.025), 0, 1);
      this.set(this.denorm(t), true);
    }, { passive: false });
    el.addEventListener('keydown', (e) => {
      const k = e.key;
      let dt = 0;
      if (k === 'ArrowUp' || k === 'ArrowRight') dt = e.shiftKey ? 0.1 : 0.01;
      else if (k === 'ArrowDown' || k === 'ArrowLeft') dt = e.shiftKey ? -0.1 : -0.01;
      else if (k === 'PageUp') dt = 0.1;
      else if (k === 'PageDown') dt = -0.1;
      else if (k === 'Home') { this.o.onStart?.(); this.set(this.o.min, true); this.o.onChange?.(this.v); e.preventDefault(); return; }
      else if (k === 'End') { this.o.onStart?.(); this.set(this.o.max, true); this.o.onChange?.(this.v); e.preventDefault(); return; }
      else return;
      e.preventDefault();
      e.stopPropagation();
      this.o.onStart?.();
      this.set(this.denorm(clamp(this.norm(this.v) + dt, 0, 1)), true);
      this.o.onChange?.(this.v);
    });
  }
}

// フェーダー：値は線形ゲイン（0〜2）。位置 t と gain = 2·t³ の関係（0dB は 79% 付近）
export const faderT = (g) => Math.cbrt(clamp(g, 0, 2) / 2);
export const faderG = (t) => 2 * t * t * t;

export class Fader {
  constructor(o) {
    this.o = Object.assign({ value: 1, height: 150, label: '', onInput: null, onChange: null, onStart: null }, o);
    this.v = this.o.value;
    this.el = h('div', { class: 'fader', style: `--fh:${this.o.height}px`, role: 'slider', tabindex: '0', 'aria-label': this.o.label || '音量', 'aria-valuemin': '-96', 'aria-valuemax': '6' });
    this.el.innerHTML = `<div class="fader-track"><div class="fader-scale">${['+6', '0', '-6', '-12', '-24', '-48'].map((d) => `<span style="bottom:${(faderT(Math.pow(10, +d / 20) / 1) * 100).toFixed(1)}%">${d}</span>`).join('')}</div><div class="fader-groove"></div><div class="fader-cap"><i></i></div></div><output class="fader-val"></output>`;
    this.cap = this.el.querySelector('.fader-cap');
    this.track = this.el.querySelector('.fader-track');
    this.out = this.el.querySelector('.fader-val');
    this.bind();
    this.render();
  }
  set(g, emit = false) {
    this.v = clamp(g, 0, 2);
    this.render();
    if (emit && this.o.onInput) this.o.onInput(this.v);
  }
  render() {
    const t = faderT(this.v);
    this.cap.style.bottom = `calc(${(t * 100).toFixed(2)}% - 14px)`;
    const db = gainToDb(this.v);
    const txt = db <= -95 ? '-∞' : (db > 0 ? '+' : '') + db.toFixed(1);
    this.out.textContent = txt;
    this.el.setAttribute('aria-valuenow', db.toFixed(1));
    this.el.setAttribute('aria-valuetext', txt + ' dB');
  }
  bind() {
    const el = this.el;
    let sy = 0, st = 0, moved = false;
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      el.focus({ preventScroll: true });
      el.setPointerCapture(e.pointerId);
      sy = e.clientY; moved = false;
      const r = this.track.getBoundingClientRect();
      const capR = this.cap.getBoundingClientRect();
      this.o.onStart?.();
      if (e.target.closest('.fader-cap') || Math.abs(e.clientY - (capR.top + capR.height / 2)) < 16) st = faderT(this.v);
      else { st = clamp(1 - (e.clientY - r.top) / r.height, 0, 1); this.set(faderG(st), true); moved = true; }
    });
    el.addEventListener('pointermove', (e) => {
      if (!el.hasPointerCapture(e.pointerId)) return;
      const r = this.track.getBoundingClientRect();
      const d = (sy - e.clientY) / r.height * (e.shiftKey ? 0.2 : 1);
      if (Math.abs(d) > 0.002) moved = true;
      this.set(faderG(clamp(st + d, 0, 1)), true);
    });
    const end = (e) => {
      if (!el.hasPointerCapture(e.pointerId)) return;
      el.releasePointerCapture(e.pointerId);
      if (moved) this.o.onChange?.(this.v);
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('dblclick', () => { this.o.onStart?.(); this.set(1, true); this.o.onChange?.(this.v); });
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (!this._wt) this.o.onStart?.();
      clearTimeout(this._wt);
      this._wt = setTimeout(() => { this._wt = 0; this.o.onChange?.(this.v); }, 350);
      this.set(faderG(clamp(faderT(this.v) - Math.sign(e.deltaY) * 0.02, 0, 1)), true);
    }, { passive: false });
    el.addEventListener('keydown', (e) => {
      let d = 0;
      if (e.key === 'ArrowUp') d = 0.01; else if (e.key === 'ArrowDown') d = -0.01;
      else if (e.key === 'PageUp') d = 0.08; else if (e.key === 'PageDown') d = -0.08;
      else return;
      e.preventDefault(); e.stopPropagation();
      this.o.onStart?.();
      this.set(faderG(clamp(faderT(this.v) + d * (e.shiftKey ? 0.3 : 1), 0, 1)), true);
      this.o.onChange?.(this.v);
    });
  }
}

// 金属トグルスイッチ
export function toggleSwitch({ label = '', on = false, onChange, small = false }) {
  const b = h('button', { class: 'tsw' + (small ? ' tsw--sm' : '') + (on ? ' is-on' : ''), type: 'button', role: 'switch', 'aria-checked': String(on), 'aria-label': label },
    h('span', { class: 'tsw-plate' }, h('span', { class: 'tsw-bat' })),
    label ? h('span', { class: 'tsw-label' }, label) : null);
  b.addEventListener('click', () => {
    const v = !b.classList.contains('is-on');
    b.classList.toggle('is-on', v);
    b.setAttribute('aria-checked', String(v));
    onChange && onChange(v);
  });
  b.setOn = (v) => { b.classList.toggle('is-on', v); b.setAttribute('aria-checked', String(v)); };
  return b;
}

// メーター（バー）: el.update(peakLin)
export function meterBar(vertical = true) {
  const el = h('div', { class: 'mbar' + (vertical ? ' mbar--v' : ' mbar--h'), 'aria-hidden': 'true' }, h('i', { class: 'mbar-fill' }), h('i', { class: 'mbar-peak' }));
  const fill = el.firstChild, pk = el.lastChild;
  let hold = 0, holdT = 0, cur = 0;
  el.update = (lin) => {
    const db = gainToDb(lin);
    const t = clamp((db + 60) / 63, 0, 1);
    cur = t > cur ? t : cur * 0.9 + t * 0.1;
    const now = performance.now();
    if (t >= hold || now - holdT > 1200) { hold = t; holdT = now; }
    const cut = ((1 - cur) * 100).toFixed(1) + '%';
    if (vertical) { fill.style.clipPath = `inset(${cut} 0 0 0)`; pk.style.bottom = (hold * 100).toFixed(1) + '%'; }
    else { fill.style.clipPath = `inset(0 ${cut} 0 0)`; pk.style.left = (hold * 100).toFixed(1) + '%'; }
    el.classList.toggle('is-clip', db > -0.3);
  };
  return el;
}
