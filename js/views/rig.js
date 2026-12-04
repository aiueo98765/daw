// リグ：オーディオインターフェース（入出力・ゲイン・モニター・遅延・チューナー・MIDI）／ペダルボード／アンプヘッド＋キャビネット
import { h, $, $$, bus, settings, clamp, toast, midiName, gainToDb } from '../util.js';
import { icon } from '../ui/icons.js';
import { Knob, toggleSwitch } from '../ui/controls.js';
import { menu, confirmBox, promptBox } from '../ui/overlay.js';
import { engine } from '../audio/engine.js';
import { io, inputError } from '../audio/io.js';
import { INST_INFO } from '../audio/instruments.js';
import { PEDAL_TYPES, PEDAL_ORDER, AMP_MODELS, AMP_KNOBS, CAB_MODELS, RIG_PRESETS, newPedal, pedalDefaults } from '../audio/fx.js';
import { state, edit, begin, end, curTrack, selectTrack } from '../project.js';
import { uid } from '../util.js';
import { midiApi } from '../midi.js';

let root, els = {}, ledSegs = [], cones = [], tunerEl;

export function mountRig(el, { go }) {
  root = el;
  bus.on('project', () => { if (!root.hidden) render(); });
  bus.on('select', () => { if (!root.hidden) render(); });
  bus.on('io', () => { if (!root.hidden) renderIface(); });
  bus.on('monitor', () => { if (!root.hidden) renderIface(); });
  bus.on('midi', () => { if (!root.hidden) renderIface(); });
  return { show: render, frame };
}

function render() {
  const t = curTrack();
  const p = state.project;
  root.replaceChildren(h('div', { class: 'rig' },
    h('header', { class: 'rig-head' },
      h('div', {}, h('p', { class: 'eyebrow' }, 'RIG'), h('h1', { class: 'h-display' }, 'アンプとエフェクター'),
        h('p', { class: 'lib-sub' }, '入力 → ペダル → アンプ → キャビネット。トラックごとに別のリグを持てます（録音は素の音のまま残るので、あとから音作りをやり直せます）。')),
      h('div', { class: 'rig-target' },
        h('span', { class: 'form-label' }, '音作りするトラック'),
        h('div', { class: 'chips', role: 'radiogroup', 'aria-label': '対象トラック' }, p.tracks.map((x) => {
          const b = h('button', { class: 'chip' + (t && x.id === t.id ? ' is-on' : ''), type: 'button', role: 'radio', 'aria-checked': String(!!t && x.id === t.id), style: `--tc:${x.color}` },
            h('span', { html: icon(x.kind === 'inst' ? INST_INFO[x.inst].icon : 'wave') }), x.name);
          b.addEventListener('click', () => selectTrack(x.id));
          return b;
        })))),
    els.iface = h('section', { class: 'iface', 'aria-label': 'オーディオインターフェース' }),
    t ? boardSection(t) : h('p', { class: 'empty' }, 'トラックがありません。スタジオでトラックを追加してください。'),
    t ? ampSection(t) : null));
  renderIface();
}

// ── オーディオインターフェース ──
async function renderIface() {
  const box = els.iface;
  if (!box) return;
  const ctx = engine.ctx;
  const { inputs, outputs } = await io.devices();
  const inSel = h('select', { class: 'select select--dark', 'aria-label': '入力デバイス' },
    h('option', { value: '' }, inputs.length && inputs[0].label ? '既定の入力' : '既定の入力（許可後に一覧表示）'),
    inputs.filter((d) => d.deviceId && d.deviceId !== 'default').map((d) => h('option', { value: d.deviceId, selected: d.deviceId === settings.get('inputId') }, d.label || '入力デバイス')));
  inSel.addEventListener('change', async () => { await openInput(inSel.value); });
  const chSeg = h('div', { class: 'seg seg--dark', role: 'radiogroup', 'aria-label': '入力チャンネル' }, [['L', 'IN 1'], ['R', 'IN 2'], ['ST', 'STEREO']].map(([v, l]) => {
    const b = h('button', { class: 'seg-b' + (settings.get('inputCh') === v ? ' is-on' : ''), type: 'button', role: 'radio', 'aria-checked': String(settings.get('inputCh') === v) }, l);
    b.addEventListener('click', () => { io.route(v); renderIface(); });
    return b;
  }));
  const openBtn = h('button', { class: 'btn btn--sm ' + (io.ready ? '' : 'btn--gold'), type: 'button' }, h('span', { html: icon(io.ready ? 'power' : 'plug') }), io.ready ? '入力を閉じる' : '入力を開く');
  openBtn.addEventListener('click', async () => { if (io.ready) { io.close(); settings.set('monitor', false); engine.updateMonitor(); renderIface(); } else await openInput(inSel.value); });

  const gain = new Knob({ min: -12, max: 36, value: settings.get('inputGainDb'), def: 0, size: 64, skin: 'gold', label: 'GAIN', unit: 'dB', format: (v) => (v > 0 ? '+' : '') + v.toFixed(1) + ' dB', onInput: (v) => io.setGainDb(v) });
  const led = h('div', { class: 'ledbar', 'aria-hidden': 'true' });
  ledSegs = [];
  for (let i = 0; i < 24; i++) { const s = h('i', { class: i >= 21 ? 'r' : i >= 16 ? 'y' : 'g' }); ledSegs.push(s); led.append(s); }
  const clip = h('span', { class: 'clip-led', title: 'クリップ（音割れ）' }, 'CLIP');
  els.clip = clip;

  const mon = toggleSwitch({ label: 'DIRECT', on: settings.get('monitor'), onChange: async (v) => {
    if (v && !io.ready) { const ok = await openInput(inSel.value); if (!ok) { mon.setOn(false); return; } }
    settings.set('monitor', v);
    engine.updateMonitor();
    renderIface();
  } });
  const target = state.project.tracks.find((x) => x.id === engine.monTarget);
  const monInfo = h('p', { class: 'iface-note' }, settings.get('monitor')
    ? (target ? `「${target.name}」のリグ越しに聞こえています` : 'オーディオトラックを選ぶと、そのアンプ越しに聞こえます')
    : 'ヘッドホンで使ってください（スピーカーだとハウリングします）');

  const outSel = h('select', { class: 'select select--dark', 'aria-label': '出力デバイス', disabled: !ctx.setSinkId },
    h('option', { value: '' }, '既定の出力'),
    outputs.filter((d) => d.deviceId && d.deviceId !== 'default').map((d) => h('option', { value: d.deviceId, selected: d.deviceId === settings.get('outputId') }, d.label || '出力デバイス')));
  outSel.addEventListener('change', async () => { const ok = await io.setOutput(outSel.value); toast(ok ? '出力先を切り替えました' : 'このブラウザでは出力先を選べません', ok ? 'ok' : 'info'); });

  // Bluetooth はブラウザが知らせる遅れより実際は 0.1〜0.3 秒長い。重ね録りがずれるので知らせる
  const outDev = outputs.find((d) => d.deviceId === (settings.get('outputId') || 'default')) || outputs[0];
  const isBt = !!outDev && /bluetooth|airpods|buds|wh-|wf-/i.test(outDev.label || '');
  const btNote = isBt ? h('p', { class: 'iface-note iface-note--warn' }, 'Bluetooth の出力は音が 0.1〜0.3 秒遅れます。重ね録りは有線のイヤホンかオーディオインターフェースで。使うときは「録音補正」を +150〜250 ms にしてください') : null;
  const ms = (s) => (s * 1000).toFixed(1);
  const outLat = (ctx.baseLatency || 0) + (ctx.outputLatency || 0);
  const latSel = h('select', { class: 'select select--dark', 'aria-label': 'バッファ' },
    [['interactive', '最小（演奏向け）'], ['0.01', '10ms'], ['0.02', '20ms'], ['balanced', '標準'], ['playback', '安定（重い曲向け）']].map(([v, l]) => h('option', { value: v, selected: settings.get('latency') === v }, l)));
  latSel.addEventListener('change', async () => {
    settings.set('latency', latSel.value);
    if (await confirmBox('バッファの変更は、オーディオを再起動すると反映されます。いま再起動しますか？（曲は保存されています）', { ok: '再起動する' })) location.reload();
  });
  const off = new Knob({ min: -60, max: 300, value: settings.get('recOffsetMs'), def: 0, size: 40, skin: 'chrome', label: '録音補正', unit: 'ms', bipolar: true, format: (v) => (v > 0 ? '+' : '') + v.toFixed(1) + ' ms', onInput: (v) => settings.set('recOffsetMs', Math.round(v * 10) / 10) });

  tunerEl = h('div', { class: 'tuner', 'aria-live': 'off' }, h('b', { class: 'tuner-note' }, '—'), h('div', { class: 'tuner-scale' }, h('i', { class: 'tuner-needle' }), h('span', { class: 'tuner-mid' })), h('small', { class: 'tuner-hz' }, '入力を開くと動きます'));

  const midiBtn = h('button', { class: 'btn btn--sm', type: 'button' }, h('span', { html: icon('keyboard') }), midiApi.enabled ? `MIDI：${midiApi.names().join('・') || '機器なし'}` : 'MIDI 機器を使う');
  midiBtn.addEventListener('click', async () => { const ok = await midiApi.enable(); if (!ok) toast('MIDI を使えませんでした（ブラウザの許可を確認してください）', 'error'); renderIface(); });

  box.replaceChildren(
    h('i', { class: 'iface-ear iface-ear--l', 'aria-hidden': 'true' }),
    h('div', { class: 'iface-face' },
      h('div', { class: 'iface-brand' }, h('span', { class: 'brand-mark' }, 'AURUM'), h('small', {}, 'I/O 2×2 · 24-BIT'),
        h('span', { class: 'iface-status' + (io.ready ? ' is-on' : '') }, h('i', { class: 'led' }), io.ready ? `${io.info.label.slice(0, 26)}` : '入力なし')),
      h('div', { class: 'iface-sec' }, h('h3', {}, 'INPUT'), inSel, chSeg, openBtn),
      h('div', { class: 'iface-sec iface-gain' }, gain.el, h('div', { class: 'iface-meter' }, led, clip)),
      h('div', { class: 'iface-sec' }, h('h3', {}, 'MONITOR'), mon, monInfo),
      h('div', { class: 'iface-sec' }, h('h3', {}, 'OUTPUT'), outSel,
        h('dl', { class: 'readout' },
          h('dt', {}, 'SR'), h('dd', {}, (ctx.sampleRate / 1000).toFixed(1) + ' kHz'),
          h('dt', {}, '出力'), h('dd', {}, ms(outLat) + ' ms'),
          h('dt', {}, '入力'), h('dd', {}, io.ready && io.info.latency ? ms(io.info.latency) + ' ms' : '—')), btNote),
      h('div', { class: 'iface-sec' }, h('h3', {}, 'BUFFER'), latSel, off.el),
      h('div', { class: 'iface-sec iface-tunersec' }, h('h3', {}, 'TUNER'), tunerEl),
      h('div', { class: 'iface-sec' }, h('h3', {}, 'MIDI'), midiBtn)),
    h('i', { class: 'iface-ear iface-ear--r', 'aria-hidden': 'true' }));
}

async function openInput(id) {
  try {
    await io.open(id);
    engine.updateMonitor();
    toast(`入力「${io.info.label}」を開きました（${io.info.channels}ch）`, 'ok');
    renderIface();
    return true;
  } catch (e) {
    toast(inputError(e), 'error', 6000);
    return false;
  }
}

// ── ペダルボード ──
function boardSection(t) {
  const deck = h('div', { class: 'board-deck', role: 'list', 'aria-label': 'ペダルの並び（左から順に通ります）' });
  deck.append(h('div', { class: 'jack', 'aria-hidden': 'true' }, h('span', { html: icon('plug') }), t.kind === 'audio' ? 'INPUT' : INST_INFO[t.inst].short));
  t.rig.pedals.forEach((ps, i) => deck.append(h('i', { class: 'cable', 'aria-hidden': 'true' }), pedalEl(t, ps, i)));
  deck.append(h('i', { class: 'cable', 'aria-hidden': 'true' }), h('div', { class: 'jack jack--out', 'aria-hidden': 'true' }, h('span', { html: icon('amp') }), t.rig.amp.on ? 'AMP' : 'MIX'));
  const add = h('button', { class: 'btn btn--gold btn--sm', type: 'button' }, h('span', { html: icon('plus') }), 'ペダルを足す');
  add.addEventListener('click', () => menu(add, PEDAL_ORDER.map((type) => ({
    label: `${PEDAL_TYPES[type].jp}`, hint: PEDAL_TYPES[type].name,
    onClick: () => edit(() => { curTrack().rig.pedals.push(newPedal(type)); }),
  }))));
  const preset = h('button', { class: 'btn btn--sm', type: 'button' }, h('span', { html: icon('sparkles') }), 'プリセット');
  preset.addEventListener('click', () => {
    const user = settings.get('userRigs') || [];
    menu(preset, [
      ...RIG_PRESETS.map((r) => ({ label: r.jp, hint: r.name, onClick: () => edit(() => { curTrack().rig = r.build(); }) })),
      user.length ? '-' : null,
      ...user.map((u) => ({ label: u.name, hint: '保存したリグ', onClick: () => edit(() => { const rig = JSON.parse(JSON.stringify(u.rig)); rig.pedals.forEach((x) => (x.id = uid('fx'))); curTrack().rig = rig; }) })),
      '-',
      { label: 'いまのリグを保存する', icon: 'save', onClick: async () => { const n = await promptBox('リグの名前', `${curTrack().name} のリグ`); if (!n) return; const list = settings.get('userRigs') || []; list.push({ name: n, rig: JSON.parse(JSON.stringify(curTrack().rig)) }); settings.set('userRigs', list.slice(-20)); toast('保存しました', 'ok'); } },
    ]);
  });
  return h('section', { class: 'board', 'aria-label': 'ペダルボード' },
    h('div', { class: 'board-head' }, h('h2', { class: 'sec-title' }, 'ペダルボード'), h('span', { class: 'hint' }, '踏むとオン／オフ。つまみは上下ドラッグ・ダブルクリックで初期値。'), h('div', { class: 'grow' }), preset, add),
    h('div', { class: 'board-wood' }, deck));
}

function pedalEl(t, ps, i) {
  const def = PEDAL_TYPES[ps.type];
  const get = () => curTrack().rig.pedals.find((x) => x.id === ps.id);
  const el = h('div', { class: `pedal pedal--${def.finish}` + (ps.on ? ' is-on' : ''), role: 'listitem', 'aria-label': def.jp, 'data-id': ps.id });
  const knobs = def.knobs.map(([id, label, min, max, dv, unit, curve]) => new Knob({
    min, max, value: ps.params[id] ?? dv, def: dv, size: def.knobs.length > 4 ? 32 : 40, skin: 'pedal', label, unit, curve: curve || 'lin',
    bipolar: min < 0 && max > 0,
    format: unit === 'ms' ? (v) => Math.round(v) + ' ms' : unit === 's' ? (v) => v.toFixed(1) + ' s' : unit === 'dB' ? (v) => (v > 0 ? '+' : '') + v.toFixed(1) + ' dB' : (v) => v.toFixed(1),
    onStart: begin,
    onInput: (v) => { const x = get(); x.params[id] = Math.round(v * 1000) / 1000; engine.syncTrack(curTrack()); },
    onChange: () => end(),
  }));
  const foot = h('button', { class: 'pedal-foot', type: 'button', 'aria-pressed': String(ps.on), 'aria-label': `${def.jp} を${ps.on ? 'オフ' : 'オン'}にする` });
  foot.addEventListener('click', () => {
    const x = get();
    begin(); x.on = !x.on; engine.syncTrack(curTrack()); end();
    el.classList.toggle('is-on', x.on);
    foot.setAttribute('aria-pressed', String(x.on));
  });
  const mv = (d) => edit(() => { const arr = curTrack().rig.pedals; const j = clamp(i + d, 0, arr.length - 1); if (j === i) return; const [x] = arr.splice(i, 1); arr.splice(j, 0, x); });
  const tools = h('div', { class: 'pedal-tools' },
    h('button', { class: 'pedal-tb', type: 'button', 'aria-label': '左へ', title: '左へ（先に通す）', html: icon('chevronL'), onclick: () => mv(-1) }),
    h('button', { class: 'pedal-tb', type: 'button', 'aria-label': '右へ', title: '右へ（後に通す）', html: icon('chevronR'), onclick: () => mv(1) }),
    h('button', { class: 'pedal-tb', type: 'button', 'aria-label': '外す', title: '外す', html: icon('close'), onclick: () => edit(() => { const r = curTrack().rig; r.pedals = r.pedals.filter((x) => x.id !== ps.id); }) }));
  el.append(
    tools,
    h('div', { class: 'pedal-knobs' + (def.knobs.length > 4 ? ' pedal-knobs--dense' : '') }, knobs.map((k) => k.el)),
    h('div', { class: 'pedal-name' }, h('b', {}, def.name), h('small', {}, def.jp)),
    h('i', { class: 'pedal-led', 'aria-hidden': 'true' }),
    foot);
  return el;
}

// ── アンプ＋キャビネット ──
function ampSection(t) {
  const rig = t.rig;
  const M = AMP_MODELS[rig.amp.model] || AMP_MODELS.clean;
  const get = () => curTrack().rig;
  const models = h('div', { class: 'amp-models', role: 'radiogroup', 'aria-label': 'アンプのモデル' }, Object.entries(AMP_MODELS).map(([k, m]) => {
    const b = h('button', { class: 'amp-model' + (rig.amp.model === k ? ' is-on' : ''), type: 'button', role: 'radio', 'aria-checked': String(rig.amp.model === k), style: `--glow:${m.glow}` }, h('i', { class: 'jewel' }), h('span', {}, m.name.split(' ')[1] || m.name));
    b.addEventListener('click', () => edit(() => { get().amp.model = k; get().amp.on = true; }));
    return b;
  }));
  const knobs = AMP_KNOBS.map(([id, label]) => new Knob({
    min: 0, max: 10, value: rig.amp.params[id] ?? 5, def: 5, size: 54, skin: 'chicken', label, format: (v) => v.toFixed(1),
    onStart: begin, onInput: (v) => { get().amp.params[id] = Math.round(v * 100) / 100; engine.syncTrack(curTrack()); }, onChange: () => end(),
  }));
  const bright = toggleSwitch({ label: 'BRIGHT', on: !!rig.amp.bright, small: true, onChange: (v) => { begin(); get().amp.bright = v; engine.syncTrack(curTrack()); end(); } });
  const power = toggleSwitch({ label: rig.amp.on ? 'ON' : 'STANDBY', on: rig.amp.on, onChange: (v) => edit(() => { get().amp.on = v; if (v && !get().cab.on) get().cab.on = true; }) });
  const tubes = h('div', { class: 'amp-tubes', 'aria-hidden': 'true' }, [0, 1, 2, 3].map(() => h('i', { class: 'tube' }, h('b'))));
  const amp = h('div', { class: 'amp' + (rig.amp.on ? ' is-on' : ''), style: `--glow:${M.glow}` },
    h('div', { class: 'amp-handle', 'aria-hidden': 'true' }),
    h('div', { class: 'amp-shell' },
      h('div', { class: 'amp-vent' }, tubes),
      h('div', { class: 'amp-panel' },
        h('div', { class: 'amp-logo' }, h('span', { class: 'brand-mark' }, 'AURUM'), h('i', {}, M.name), h('small', {}, M.jp)),
        models,
        h('div', { class: 'amp-knobs' }, knobs.map((k) => k.el)),
        h('div', { class: 'amp-sw' }, bright, power, h('i', { class: 'jewel jewel--power', 'aria-hidden': 'true' })))));
  els.amp = amp;

  const cabSel = h('div', { class: 'seg seg--dark seg--wrap', role: 'radiogroup', 'aria-label': 'キャビネット' }, Object.entries(CAB_MODELS).map(([k, c]) => {
    const on = rig.cab.model === k;
    const b = h('button', { class: 'seg-b' + (on ? ' is-on' : ''), type: 'button', role: 'radio', 'aria-checked': String(on) }, c.name.replace(/ .*/, ''), h('small', {}, ' ' + c.name.split(' ').slice(1).join(' ')));
    b.addEventListener('click', () => edit(() => { get().cab.model = k; get().cab.on = true; }));
    return b;
  }));
  const mic = h('div', { class: 'seg seg--dark', role: 'radiogroup', 'aria-label': 'マイク位置' }, [['center', 'マイク中央（明るい）'], ['edge', 'マイク端（太い）']].map(([v, l]) => {
    const b = h('button', { class: 'seg-b' + (rig.cab.mic === v ? ' is-on' : ''), type: 'button', role: 'radio', 'aria-checked': String(rig.cab.mic === v) }, l);
    b.addEventListener('click', () => edit(() => { get().cab.mic = v; }));
    return b;
  }));
  const cabOn = toggleSwitch({ label: 'CABINET', on: rig.cab.on, onChange: (v) => edit(() => { get().cab.on = v; }) });
  const n = (CAB_MODELS[rig.cab.model] || CAB_MODELS['2x12']).name.match(/(\d)×(\d+)/);
  const count = n ? +n[1] : 2;
  cones = [];
  const grille = h('div', { class: 'cab-grille cab-grille--' + count, 'aria-hidden': 'true' });
  for (let i = 0; i < Math.min(count, 4); i++) { const c = h('i', { class: 'cone' }, h('b')); cones.push(c); grille.append(c); }
  const cab = h('div', { class: 'cab' + (rig.cab.on ? ' is-on' : '') }, h('div', { class: 'cab-shell' }, grille, h('span', { class: 'cab-badge' }, 'AURUM')));
  return h('section', { class: 'ampstack', 'aria-label': 'アンプとキャビネット' },
    h('div', { class: 'board-head' }, h('h2', { class: 'sec-title' }, 'アンプ'), h('span', { class: 'hint' }, rig.amp.on ? `${M.jp} ― 真空管が音に合わせて灯ります` : 'STANDBY（アンプを通さない素の音）')),
    amp,
    h('div', { class: 'cab-row' }, cab, h('div', { class: 'cab-ctl' }, h('h3', { class: 'form-label' }, 'キャビネット'), cabOn, cabSel, mic)));
}

let tunerT = 0, tunerHold = null;
function frame() {
  if (!root || root.hidden) return;
  // 入力メーター
  if (ledSegs.length) {
    const pk = io.ready ? io.peak() : 0;
    const db = gainToDb(pk);
    const lit = Math.round(clamp((db + 54) / 54, 0, 1) * ledSegs.length);
    ledSegs.forEach((s, i) => s.classList.toggle('on', i < lit));
    if (pk > 0.98) els.clipT = performance.now();
    els.clip && els.clip.classList.toggle('on', performance.now() - (els.clipT || 0) < 700);
  }
  // アンプの真空管とスピーカー
  const t = curTrack();
  const s = t && engine.strips.get(t.id);
  const lv = s ? Math.min(1, s.peak() * 1.6) : 0;
  if (els.amp) els.amp.style.setProperty('--lvl', lv.toFixed(3));
  for (const c of cones) c.style.setProperty('--push', (lv * 0.06).toFixed(4));
  // チューナー
  const now = performance.now();
  if (tunerEl && io.ready && now - tunerT > 70) {
    tunerT = now;
    const r = io.pitch();
    const note = tunerEl.querySelector('.tuner-note'), nd = tunerEl.querySelector('.tuner-needle'), hz = tunerEl.querySelector('.tuner-hz');
    if (r) {
      // 同じ音の間は針をなめらかに。音が変わったらすぐ切り替える
      const same = tunerHold && tunerHold.midi === r.midi;
      const cents = same ? tunerHold.cents + (r.cents - tunerHold.cents) * 0.4 : r.cents;
      const f = same ? tunerHold.f + (r.f - tunerHold.f) * 0.4 : r.f;
      tunerHold = { midi: r.midi, cents, f, t: now };
      note.textContent = midiName(r.midi);
      nd.style.setProperty('--c', clamp(cents, -50, 50).toFixed(1));
      tunerEl.classList.toggle('is-ok', Math.abs(cents) < 4);
      tunerEl.classList.remove('is-idle');
      hz.textContent = f.toFixed(1) + ' Hz  ' + (cents > 0 ? '+' : '') + cents.toFixed(0) + '¢';
    } else if (!tunerHold || now - tunerHold.t > 600) {
      // 音が途切れても少しの間は最後の音を残し、そのあと待ち状態に戻す
      if (tunerHold !== 0) {
        tunerHold = 0;
        note.textContent = '—';
        nd.style.setProperty('--c', '0');
        hz.textContent = '音を鳴らすと測ります';
        tunerEl.classList.remove('is-ok');
        tunerEl.classList.add('is-idle');
      }
    }
  }
}
