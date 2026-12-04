// ミキサー：チャンネルストリップ（フェーダー・パン・リバーブ送り・M/S/録音・リグへの入口）とマスター
import { h, bus, clamp } from '../util.js';
import { icon } from '../ui/icons.js';
import { Knob, Fader, meterBar } from '../ui/controls.js';
import { engine } from '../audio/engine.js';
import { INST_INFO } from '../audio/instruments.js';
import { state, edit, begin, end, selectTrack } from '../project.js';

export function mountMixer(el, { go }) {
  const meters = new Map();
  let masterM = null;
  const wrap = h('div', { class: 'mixer' });
  el.append(wrap);

  function strip(t) {
    const tr = () => state.project.tracks.find((x) => x.id === t.id);
    const sel = t.id === state.selTrack;
    const el = h('div', { class: 'ch' + (sel ? ' is-sel' : ''), style: `--tc:${t.color}`, role: 'group', 'aria-label': t.name });
    const name = h('button', { class: 'ch-name', type: 'button', title: t.name, onclick: () => selectTrack(t.id) },
      h('span', { class: 'ch-ico', html: icon(t.kind === 'inst' ? INST_INFO[t.inst].icon : 'wave') }), h('span', { class: 'ch-label' }, t.name));
    const fx = t.rig.pedals.filter((p) => p.on).length;
    const rig = h('button', { class: 'ch-rig' + (t.rig.amp.on || fx ? ' is-on' : ''), type: 'button', title: 'アンプ・エフェクトを開く', onclick: () => { selectTrack(t.id); go('rig'); } },
      t.rig.amp.on ? 'AMP' : 'DI', fx ? h('small', {}, ` +${fx}`) : null);
    const send = new Knob({ min: 0, max: 1, value: t.send ?? 0, def: 0.12, size: 30, skin: 'gold', label: 'REV', format: (v) => Math.round(v * 100) + '%',
      onStart: begin, onInput: (v) => { tr().send = v; engine.syncTrack(tr()); }, onChange: () => end() });
    const pan = new Knob({ min: -1, max: 1, value: t.pan, def: 0, size: 30, skin: 'chrome', label: 'PAN', bipolar: true,
      format: (v) => (Math.abs(v) < 0.01 ? 'C' : v < 0 ? 'L' + Math.round(-v * 100) : 'R' + Math.round(v * 100)),
      onStart: begin, onInput: (v) => { tr().pan = v; engine.syncTrack(tr()); }, onChange: () => end() });
    const fader = new Fader({ value: t.vol, height: 0, label: t.name + ' の音量',
      onStart: begin, onInput: (v) => { tr().vol = v; engine.syncTrack(tr()); }, onChange: () => end() });
    const m = meterBar(true);
    meters.set(t.id, m);
    const b = (cls, txt, title, on, fn) => h('button', { class: 'th-b ' + cls + (on ? ' is-on' : ''), type: 'button', 'aria-pressed': String(!!on), title, 'aria-label': title, onclick: fn }, txt);
    el.append(
      h('i', { class: 'ch-color', 'aria-hidden': 'true' }),
      name, rig,
      h('div', { class: 'ch-knobs' }, send.el, pan.el),
      h('div', { class: 'ch-fader' }, fader.el, m),
      h('div', { class: 'ch-btns' },
        b('th-mute', 'M', 'ミュート', t.mute, () => edit(() => { tr().mute = !tr().mute; })),
        b('th-solo', 'S', 'ソロ', t.solo, () => edit(() => { tr().solo = !tr().solo; })),
        b('th-arm', '●', '録音待機', t.arm, () => edit(() => { tr().arm = !tr().arm; }))));
    return el;
  }

  function masterStrip() {
    const p = state.project;
    const el = h('div', { class: 'ch ch--master', role: 'group', 'aria-label': 'マスター' });
    const fader = new Fader({ value: p.master?.vol ?? 1, label: 'マスター音量', onStart: begin, onInput: (v) => { state.project.master.vol = v; engine.sync(); }, onChange: () => end() });
    masterM = [meterBar(true), meterBar(true)];
    el.append(
      h('div', { class: 'ch-name ch-name--master' }, h('span', { class: 'brand-mark brand-mark--sm' }, 'MASTER')),
      h('p', { class: 'ch-note' }, 'リミッター付き'),
      h('div', { class: 'ch-fader ch-fader--master' }, fader.el, masterM[0], masterM[1]));
    return el;
  }

  function render() {
    const p = state.project;
    if (!p) return;
    meters.clear();
    const strips = p.tracks.map(strip);
    wrap.replaceChildren(h('div', { class: 'mixer-cheek', 'aria-hidden': 'true' }), h('div', { class: 'mixer-strips' }, ...strips), masterStrip(), h('div', { class: 'mixer-cheek', 'aria-hidden': 'true' }));
  }
  bus.on('project', () => { if (!el.hidden) render(); });
  bus.on('select', () => { if (!el.hidden) render(); });
  bus.on('project-open', () => render());

  function frame() {
    if (el.hidden || !el.offsetParent) return;
    const p = state.project;
    for (const t of p.tracks) {
      const m = meters.get(t.id), s = engine.strips.get(t.id);
      if (m && s) m.update(s.peak());
    }
    if (masterM) {
      const [[l], [r]] = engine.masterPeaks();
      masterM[0].update(l); masterM[1].update(r);
    }
  }
  return { render, frame };
}
