// コードパッド：ワンタップでピアノ／ギター／エレキ／ベースの和音。押している間だけ鳴る。ギターは上半分でダウン・下半分でアップ
import { h, bus, settings, clamp, toast, isTyping } from '../util.js';
import { icon } from '../ui/icons.js';
import { Knob, toggleSwitch } from '../ui/controls.js';
import { engine } from '../audio/engine.js';
import { INST_INFO } from '../audio/instruments.js';
import { KEY_NAMES, diatonic, spice, MODS, applyMod, PROGRESSIONS, chordName, noteName, pianoVoicing, guitarVoicing, bassNote, chordPcs } from '../theory.js';
import { state, edit, writeChord, writeProgression, progressionChords, PATTERNS, barBeats } from '../project.js';

const INSTS = ['piano', 'guitar', 'eguitar', 'bass'];
const DIA_CODES = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7'];
const SPI_CODES = ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU'];
const FUNC_MAJ = { 0: 'T', 4: 'T', 9: 'T', 2: 'S', 5: 'S', 7: 'D', 11: 'D' };
const FUNC_MIN = { 0: 'T', 3: 'T', 8: 'T', 2: 'S', 5: 'S', 7: 'D', 10: 'D' };
const FUNC_JP = { T: '落ち着く', S: '広がる', D: '帰りたくなる', X: 'スパイス' };

let root, els = {}, mod = 'tri', prevPiano = null, sig = '', audition = null;
const patterns = {};
const active = new Map();

export function mountChords(el) {
  root = el;
  bus.on('project', () => { if (!root.hidden) softRefresh(); });
  bus.on('project-open', () => { prevPiano = null; sig = ''; if (!root.hidden) render(); });
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('keyup', onKeyUp, true);
  window.addEventListener('blur', releaseAll);
  return { show: render, hide: () => { releaseAll(); stopAudition(); }, frame };
}

// ♭の付く借用和音はフラットで書く（D メジャーの ♭VI は A♯ ではなく B♭）
const spellOf = (c) => (c && /♭/.test(c.deg) ? 'flat' : null);
const qualFor = (c) => (mod === 'tri' ? c.t : applyMod(c, mod));
const progKey = (p) => (p.mode === 'minor' ? (p.key + 3) % 12 : p.key);

// 曲のキーが変わったときだけ作り直す（書き込み中にパッドを消すと音が切れるため）
function softRefresh() {
  const p = state.project;
  if (`${p.id}|${p.key}|${p.mode}|${p.sig}` !== sig) render();
}

function render() {
  const p = state.project;
  if (!p) return;
  sig = `${p.id}|${p.key}|${p.mode}|${p.sig}`;
  releaseAll();
  const insts = settings.get('chordInst');

  // ── キー ──
  const keySel = h('select', { class: 'select select--dark', 'aria-label': 'キー' }, KEY_NAMES.map((k, i) => h('option', { value: i, selected: i === p.key }, k)));
  keySel.addEventListener('change', () => edit((q) => { q.key = +keySel.value; }));
  const modeSeg = seg('調', [['major', 'メジャー'], ['minor', 'マイナー']], p.mode, (v) => edit((q) => { q.mode = v; }));

  // ── 楽器 ──
  const instChips = h('div', { class: 'chips', role: 'group', 'aria-label': '鳴らす楽器（複数可）' }, INSTS.map((k) => {
    const on = insts.includes(k);
    const b = h('button', { class: 'chip chip--inst' + (on ? ' is-on' : ''), type: 'button', 'aria-pressed': String(on) },
      h('span', { html: icon(INST_INFO[k].icon) }), INST_INFO[k].name);
    b.addEventListener('click', () => {
      let list = settings.get('chordInst').slice();
      list = list.includes(k) ? list.filter((x) => x !== k) : [...list, k];
      if (!list.length) { toast('楽器は1つ以上選んでください', 'info'); return; }
      settings.set('chordInst', INSTS.filter((x) => list.includes(x)));
      render();
    });
    return b;
  }));
  const vel = new Knob({ min: 0.2, max: 1, value: settings.get('chordVel'), def: 0.78, size: 44, skin: 'gold', label: '強さ', format: (v) => Math.round(v * 100) + '%', onInput: (v) => settings.set('chordVel', Math.round(v * 100) / 100) });
  const lead = toggleSwitch({ label: 'なめらか転回', small: true, on: settings.get('voiceLead'), onChange: (v) => { settings.set('voiceLead', v); prevPiano = null; } });

  // ── 書き込み ──
  const bb = barBeats(p);
  const lenSeg = seg('長さ', [[1, '1拍'], [2, '2拍'], [bb, '1小節'], [bb * 2, '2小節']], settings.get('chordLen'), (v) => settings.set('chordLen', +v));
  const write = toggleSwitch({ label: '押したら曲に書く', on: settings.get('chordWrite'), onChange: (v) => { settings.set('chordWrite', v); root.querySelector('.cp-write').classList.toggle('is-on', v); } });
  els.cursor = h('output', { class: 'cp-cursor' });
  const patRow = h('div', { class: 'cp-pats' }, insts.map((k) => {
    const s = h('select', { class: 'select select--dark select--sm', 'aria-label': `${INST_INFO[k].name}の弾き方` }, PATTERNS[k].map(([v, l]) => h('option', { value: v, selected: (patterns[k] || PATTERNS[k][0][0]) === v }, l)));
    s.addEventListener('change', () => { patterns[k] = s.value; });
    return h('label', { class: 'cp-pat' }, h('span', { html: icon(INST_INFO[k].icon) }), s);
  }));

  // ── 変化（7th など） ──
  const mods = h('div', { class: 'cp-mods', role: 'radiogroup', 'aria-label': '和音の色' }, MODS.map((m) => {
    const on = mod === m.id;
    const b = h('button', { class: 'cp-mod' + (on ? ' is-on' : ''), type: 'button', role: 'radio', 'aria-checked': String(on) }, m.label);
    b.addEventListener('click', () => { mod = m.id; render(); });
    return b;
  }));

  const dia = diatonic(p.key, p.mode), spi = spice(p.key, p.mode);
  const showStrum = insts.some((k) => k === 'guitar' || k === 'eguitar');
  els.info = h('div', { class: 'cp-info', 'aria-live': 'polite' });

  root.replaceChildren(h('div', { class: 'chords' + (showStrum ? ' has-strum' : '') },
    h('header', { class: 'rig-head' },
      h('div', {}, h('p', { class: 'eyebrow' }, 'CHORD PADS'), h('h1', { class: 'h-display' }, 'ワンタップでコード'),
        h('p', { class: 'lib-sub' }, `押している間だけ鳴ります。キーボードなら 1〜7 と Q〜U。${showStrum ? 'ギターはパッドの上半分で↓ダウン、下半分で↑アップ。' : ''}`))),
    h('section', { class: 'cp-console', 'aria-label': '設定' },
      h('div', { class: 'cp-group' }, h('span', { class: 'form-label' }, 'キー'), h('div', { class: 'row' }, keySel, modeSeg)),
      h('div', { class: 'cp-group cp-group--grow' }, h('span', { class: 'form-label' }, '鳴らす楽器'), instChips),
      h('div', { class: 'cp-group cp-group--knob' }, vel.el, lead)),
    h('div', { class: 'cp-stage' },
      h('section', { class: 'cp-board', 'aria-label': 'コードパッド' },
        mods,
        h('h2', { class: 'cp-h' }, h('span', {}, 'このキーの和音'), h('small', {}, `${KEY_NAMES[p.key]}${p.mode === 'minor' ? ' マイナー' : ' メジャー'}`)),
        h('div', { class: 'cp-pads' }, dia.map((c, i) => pad(c, i, 'dia', String(i + 1)))),
        h('h2', { class: 'cp-h' }, h('span', {}, 'スパイス'), h('small', {}, '借りてくる和音・ドミナントへの寄り道')),
        h('div', { class: 'cp-pads cp-pads--spice' }, spi.map((c, i) => pad(c, i, 'spice', 'QWERTYU'[i])))),
      els.info),
    h('section', { class: 'cp-write' + (settings.get('chordWrite') ? ' is-on' : ''), 'aria-label': '曲に書く' },
      h('div', { class: 'cp-write-main' }, write, lenSeg, els.cursor),
      h('div', { class: 'cp-write-sub' }, h('span', { class: 'form-label' }, '書くときの弾き方'), patRow),
      h('p', { class: 'hint' }, '停止中は再生位置に書いて、そのぶん先へ進みます。続けて押せば進行がそのまま並びます（Ctrl+Z で戻せます）。')),
    h('section', { class: 'cp-progs', 'aria-label': '定番の進行' },
      h('div', { class: 'board-head' }, h('h2', { class: 'sec-title' }, '定番の進行'), h('span', { class: 'hint' }, '▶で試し聴き、「曲に書く」で再生位置から並べます')),
      h('div', { class: 'prog-grid' }, PROGRESSIONS.map(progCard)))));
  showInfo(null);
  frame(true);
}

function seg(label, items, cur, onPick) {
  const el = h('div', { class: 'seg seg--dark', role: 'radiogroup', 'aria-label': label });
  items.forEach(([v, l]) => {
    const on = String(v) === String(cur);
    const b = h('button', { class: 'seg-b' + (on ? ' is-on' : ''), type: 'button', role: 'radio', 'aria-checked': String(on) }, l);
    b.addEventListener('click', () => {
      el.querySelectorAll('.seg-b').forEach((x) => { x.classList.toggle('is-on', x === b); x.setAttribute('aria-checked', String(x === b)); });
      onPick(v);
    });
    el.append(b);
  });
  return el;
}

function pad(c, i, kind, key) {
  const p = state.project;
  const qual = qualFor(c);
  const fn = kind === 'spice' ? 'X' : (p.mode === 'minor' ? FUNC_MIN : FUNC_MAJ)[c.o] || 'T';
  const name = chordName(c.root, qual, p.key, p.mode, null, spellOf(c));
  const b = h('button', { class: `pad pad--${fn}`, type: 'button', 'data-k': kind + i, 'aria-label': `${name}（${c.label}）キー ${key}` },
    h('span', { class: 'pad-deg' }, c.label),
    h('b', { class: 'pad-name' }, name),
    h('small', { class: 'pad-tip' }, kind === 'spice' ? c.tip || '寄り道' : FUNC_JP[fn]),
    h('kbd', { class: 'pad-key' }, key),
    h('i', { class: 'pad-glow', 'aria-hidden': 'true' }),
    h('i', { class: 'pad-strum', 'aria-hidden': 'true' }));
  b.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    e.preventDefault();
    try { b.setPointerCapture(e.pointerId); } catch {}
    const r = b.getBoundingClientRect();
    const y = (e.clientY - r.top) / r.height;
    press('p' + e.pointerId, c, b, y < 0.5, e.pointerType === 'touch' ? 1 : clamp(1.08 - Math.abs(y - 0.5) * 0.3, 0.85, 1));
  });
  const up = (e) => release('p' + e.pointerId);
  b.addEventListener('pointerup', up);
  b.addEventListener('pointercancel', up);
  b.addEventListener('lostpointercapture', up);
  b.addEventListener('contextmenu', (e) => e.preventDefault());
  b.addEventListener('keydown', (e) => {
    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); e.stopPropagation(); press('focus', c, b, true); }
  });
  b.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.stopPropagation(); release('focus'); } });
  return b;
}

function press(id, c, el, down = true, velMul = 1) {
  release(id);
  const qual = qualFor(c);
  const ch = { root: c.root, qual, bass: null };
  const vel = settings.get('chordVel') * velMul;
  const insts = settings.get('chordInst');
  const handles = [];
  const shown = {};
  for (const inst of insts) {
    if (inst === 'piano') {
      const vc = pianoVoicing(ch.root, qual, settings.get('voiceLead') ? prevPiano : null, ch.bass);
      prevPiano = vc.rh;
      handles.push(engine.hold('piano', vc.all, vel, 0));
      shown.keys = vc.all;
    } else if (inst === 'bass') {
      const n = bassNote(ch.root, ch.bass);
      handles.push(engine.hold('bass', [n], vel, 0));
      shown.bass = n;
    } else {
      const gv = guitarVoicing(ch.root, qual, ch.bass);
      const notes = down ? gv.notes : [...gv.notes].reverse();
      handles.push(engine.hold(inst, notes, vel * (down ? 1 : 0.86), inst === 'eguitar' ? 0.011 : 0.017));
      shown.gtr = gv;
    }
  }
  active.set(id, { handles, el });
  el.classList.add('is-down');
  el.classList.toggle('is-up', !down);
  showInfo(ch, c, shown);
  if (settings.get('chordWrite') && !engine.T.recording) writeAtHead(ch);
}

function release(id) {
  const a = active.get(id);
  if (!a) return;
  active.delete(id);
  for (const x of a.handles) x.release();
  if (![...active.values()].some((x) => x.el === a.el)) a.el.classList.remove('is-down', 'is-up');
}
function releaseAll() { for (const id of [...active.keys()]) release(id); }

function writeAtHead(ch) {
  const len = settings.get('chordLen');
  const insts = settings.get('chordInst');
  const playing = engine.T.playing;
  const beat = playing ? Math.max(0, Math.round(engine.beatNow() / len) * len) : engine.T.pos;
  writeChord(ch, beat, len, insts, patterns);
  if (!playing) engine.setPos(beat + len);
}

// ── 鳴っている和音の表示 ──
function showInfo(ch, c, shown = {}) {
  const p = state.project;
  if (!els.info) return;
  if (!ch) {
    els.info.replaceChildren(
      h('p', { class: 'cp-info-eyebrow' }, 'NOW PLAYING'),
      h('b', { class: 'cp-info-name cp-info-name--idle' }, '—'),
      h('p', { class: 'cp-info-sub' }, 'パッドを押すと、ここに構成音と押さえ方が出ます'),
      h('div', { class: 'cp-kb', html: kbSvg([]) }),
      h('div', { class: 'cp-gtr', html: gtrSvg(guitarVoicing(p.key, p.mode === 'minor' ? 'm' : '')) }));
    return;
  }
  const pcs = chordPcs(ch.root, ch.qual);
  const gv = shown.gtr || guitarVoicing(ch.root, ch.qual, ch.bass);
  const keys = shown.keys || (shown.gtr ? shown.gtr.notes : []).concat(shown.bass != null ? [shown.bass] : []);
  els.info.replaceChildren(
    h('p', { class: 'cp-info-eyebrow' }, c.label + (c.tip ? ` · ${c.tip}` : '')),
    h('b', { class: 'cp-info-name' }, chordName(ch.root, ch.qual, p.key, p.mode, ch.bass, spellOf(c))),
    h('p', { class: 'cp-info-sub' }, pcs.map((x) => noteName(x, p.key, p.mode, spellOf(c))).join(' · ')),
    h('div', { class: 'cp-kb', html: kbSvg(keys.length ? keys : pcs.map((x) => 60 + x)) }),
    h('div', { class: 'cp-gtr', html: gtrSvg(gv) }));
}

function kbSvg(notes, lo = 36, hi = 84) {
  const set = new Set(notes);
  const W = 13, H = 58, whites = [], blacks = [];
  let x = 0;
  for (let m = lo; m <= hi; m++) {
    const isB = [1, 3, 6, 8, 10].includes(m % 12);
    if (!isB) { whites.push(`<rect x="${x * W + 0.5}" y="0.5" width="${W - 1.5}" height="${H}" rx="2.5" class="kw${set.has(m) ? ' on' : ''}"/>`); x++; }
    else blacks.push(`<rect x="${x * W - 4.25}" y="0.5" width="8.5" height="${H * 0.6}" rx="1.6" class="kb${set.has(m) ? ' on' : ''}"/>`);
  }
  return `<svg viewBox="0 0 ${x * W} ${H + 1}" class="mini-kb" aria-hidden="true">${whites.join('')}${blacks.join('')}</svg>`;
}

function gtrSvg(gv) {
  const fretted = gv.frets.filter((f) => f > 0);
  const maxF = fretted.length ? Math.max(...fretted) : 0;
  const base = maxF <= 5 ? 1 : gv.base;
  const x0 = 22, y0 = 26, sx = 17, fy = 22, nF = 5;
  const out = [];
  for (let j = 0; j <= nF; j++) out.push(`<line x1="${x0}" x2="${x0 + 5 * sx}" y1="${y0 + j * fy}" y2="${y0 + j * fy}" class="${j === 0 && base === 1 ? 'g-nut' : 'g-fret'}"/>`);
  for (let i = 0; i < 6; i++) out.push(`<line x1="${x0 + i * sx}" x2="${x0 + i * sx}" y1="${y0}" y2="${y0 + nF * fy}" class="g-str" style="stroke-width:${1.6 - i * 0.18}"/>`);
  if (gv.barre) {
    const strs = gv.frets.map((f, i) => (f === gv.barre ? i : -1)).filter((i) => i >= 0);
    if (strs.length > 1) {
      const y = y0 + (gv.barre - base + 0.5) * fy;
      out.push(`<rect x="${x0 + strs[0] * sx - 6}" y="${y - 6}" width="${(strs[strs.length - 1] - strs[0]) * sx + 12}" height="12" rx="6" class="g-barre"/>`);
    }
  }
  gv.frets.forEach((f, i) => {
    const x = x0 + i * sx;
    if (f < 0) out.push(`<text x="${x}" y="${y0 - 9}" class="g-mark">×</text>`);
    else if (f === 0) out.push(`<circle cx="${x}" cy="${y0 - 13}" r="4.2" class="g-open"/>`);
    else out.push(`<circle cx="${x}" cy="${y0 + (f - base + 0.5) * fy}" r="6.4" class="g-dot"/>`);
  });
  if (base > 1) out.push(`<text x="${x0 + 5 * sx + 8}" y="${y0 + fy * 0.68}" class="g-base">${base}fr</text>`);
  return `<svg viewBox="0 0 ${x0 + 5 * sx + 34} ${y0 + nF * fy + 8}" class="mini-gtr" aria-hidden="true">${out.join('')}</svg>`;
}

// ── 定番の進行 ──
function progCard(pr) {
  const p = state.project;
  const chs = progressionChords(pr, progKey(p));
  const chips = chs.map((c) => h('span', { class: 'prog-chip', style: `--w:${c.beats}` }, chordName(c.root, c.qual, p.key, p.mode, c.bass)));
  const play = h('button', { class: 'pbtn', type: 'button', 'aria-label': `${pr.name}を試し聴き`, html: icon('play') });
  play.addEventListener('click', () => auditionProg(pr, chips, play));
  const write = h('button', { class: 'btn btn--sm', type: 'button' }, h('span', { html: icon('pen') }), '曲に書く');
  write.addEventListener('click', () => {
    const q = state.project;
    const bb = barBeats(q);
    const start = engine.T.playing ? Math.floor(engine.beatNow() / bb) * bb : Math.floor(engine.T.pos / bb + 1e-6) * bb;
    const insts = settings.get('chordInst');
    writeProgression(pr, progKey(q), start, insts, patterns, 1);
    const total = progressionChords(pr, 0).reduce((a, c) => a + c.beats, 0);
    if (!engine.T.playing) engine.setPos(start + total);
    toast(`「${pr.name}」を ${Math.floor(start / bb) + 1} 小節目から書きました（${insts.map((k) => INST_INFO[k].name).join('・')}）`, 'ok', 3200);
  });
  return h('article', { class: 'prog' },
    h('div', { class: 'prog-head' }, play, h('div', {}, h('b', { class: 'prog-name' }, pr.name), h('small', { class: 'prog-mood' }, pr.mood))),
    h('div', { class: 'prog-chips' }, chips),
    h('div', { class: 'prog-foot' }, h('span', { class: 'prog-sub' }, pr.sub), write));
}

function auditionProg(pr, chips, btn) {
  if (audition) { const same = audition.pr === pr; stopAudition(); if (same) return; }
  const p = state.project;
  const spb = 60 / p.bpm;
  const ctx = engine.ctx;
  if (ctx.state !== 'running') ctx.resume();
  const chs = progressionChords(pr, progKey(p));
  const insts = settings.get('chordInst');
  const vel = settings.get('chordVel');
  const lat = ((ctx.baseLatency || 0) + (ctx.outputLatency || 0)) * 1000;
  let t = ctx.currentTime + 0.08;
  const voices = [], timers = [];
  let pv = null;
  chs.forEach((c, i) => {
    const dur = c.beats * spb;
    for (const inst of insts) {
      if (inst === 'piano') {
        const vc = pianoVoicing(c.root, c.qual, pv, c.bass);
        pv = vc.rh;
        vc.all.forEach((m) => voices.push(engine.trigger('piano', m, vel * 0.92, t, dur * 0.97)));
      } else if (inst === 'bass') {
        voices.push(engine.trigger('bass', bassNote(c.root, c.bass), vel, t, dur * 0.92));
      } else {
        const gv = guitarVoicing(c.root, c.qual, c.bass);
        gv.notes.forEach((m, j) => voices.push(engine.trigger(inst, m, vel * 0.86, t + j * 0.017, dur * 0.94)));
      }
    }
    timers.push(setTimeout(() => chips.forEach((x, j) => x.classList.toggle('is-on', j === i)), (t - ctx.currentTime) * 1000 + lat));
    t += dur;
  });
  timers.push(setTimeout(stopAudition, (t - ctx.currentTime) * 1000 + lat + 120));
  audition = { pr, voices, timers, btn, chips };
  btn.classList.add('is-on');
  btn.innerHTML = icon('stop');
  btn.setAttribute('aria-label', '止める');
}

function stopAudition() {
  if (!audition) return;
  const a = audition;
  audition = null;
  a.timers.forEach(clearTimeout);
  const now = engine.ctx.currentTime;
  a.voices.forEach((v) => v && v.release(now, 0.08));
  // まだ来ていない「鍵盤が光る」予定を取り消す
  const at = engine.audibleTime();
  engine.vis = engine.vis.filter((e) => e.live || e.t <= at || !e.on).map((e) => (!e.on && e.t > at ? { ...e, t: at } : e));
  a.chips.forEach((x) => x.classList.remove('is-on'));
  a.btn.classList.remove('is-on');
  a.btn.innerHTML = icon('play');
  a.btn.setAttribute('aria-label', `${a.pr.name}を試し聴き`);
}

// ── キーボード：1〜7 と Q〜U ──
function onKey(e) {
  if (!root || root.hidden || isTyping() || e.ctrlKey || e.metaKey || e.altKey) return;
  let i = DIA_CODES.indexOf(e.code), kind = 'dia';
  if (i < 0) { i = SPI_CODES.indexOf(e.code); kind = 'spice'; }
  if (i < 0) return;
  e.preventDefault();
  e.stopPropagation();
  if (e.repeat) return;
  const p = state.project;
  const list = kind === 'dia' ? diatonic(p.key, p.mode) : spice(p.key, p.mode);
  const el = root.querySelector(`[data-k="${kind}${i}"]`);
  if (el) press('k' + e.code, list[i], el, !e.shiftKey);
}
function onKeyUp(e) {
  if (!root || root.hidden) return;
  if (DIA_CODES.includes(e.code) || SPI_CODES.includes(e.code)) { e.stopPropagation(); release('k' + e.code); }
}

let lastPos = -1;
function frame(force) {
  if (!root || root.hidden || !els.cursor) return;
  const b = engine.T.playing ? engine.beatNow() : engine.T.pos;
  if (!force && Math.abs(b - lastPos) < 0.01) return;
  lastPos = b;
  const bb = barBeats(state.project);
  els.cursor.textContent = `書き込み位置 ${Math.floor(b / bb) + 1} 小節 ${Math.floor(b % bb) + 1} 拍`;
}
