// スタジオ：トラック一覧・タイムライン（キャンバス描画）・下段（ミキサー/ピアノロール）
import { h, $, $$, bus, settings, clamp, uid, toast, dbToGain, gainToDb } from '../util.js';
import { icon } from '../ui/icons.js';
import { Knob, meterBar } from '../ui/controls.js';
import { menu, promptBox, confirmBox } from '../ui/overlay.js';
import { engine } from '../audio/engine.js';
import { io, inputError } from '../audio/io.js';
import { INST_INFO } from '../audio/instruments.js';
import { db } from '../store.js';
import {
  state, edit, begin, end, barBeats, selectTrack, addTrack, removeTrack, duplicateTrack, clipEnd, findClip, TRACK_COLORS,
} from '../project.js';
import { mountMixer } from './mixer.js';
import { mountRoll } from './pianoroll.js';

const RULER_H = 38;
let TH = 84;
const V = { ppb: 34, sx: 0, sy: 0, w: 0, h: 0, dpr: 1, follow: true };
let cv, og, g, ov, tl, headsInner, dirty = true, mixer, roll, dockBody, rootEl, goFn;
let clipboard = null;

export const studioApi = {};

export function snapVal() {
  const s = settings.get('snap');
  if (s === -1) return barBeats();
  return s;
}
const snapB = (b, bypass) => { const s = snapVal(); return !s || bypass ? b : Math.round(b / s) * s; };

export function mountStudio(el, { go }) {
  rootEl = el;
  goFn = go;
  V.ppb = settings.get('zoom');
  el.innerHTML = `
  <div class="studio">
    <div class="st-toolbar">
      <div class="tg">
        <button class="btn btn--sm" type="button" data-a="add">${icon('plus')}<span>トラック</span></button>
      </div>
      <div class="tg" role="group" aria-label="編集">
        <label class="tsel" title="グリッド（スナップ）"><span class="tsel-ico">${icon('magnet')}</span>
          <select data-a="snap" aria-label="スナップ">
            <option value="-1">小節</option><option value="1">1/4</option><option value="0.5">1/8</option><option value="0.25">1/16</option><option value="0.125">1/32</option><option value="0">オフ</option>
          </select></label>
        <button class="ibtn" type="button" data-a="split" aria-label="再生位置で分割" title="再生位置で分割（S）">${icon('scissors')}</button>
        <button class="ibtn" type="button" data-a="dup" aria-label="複製" title="複製（Ctrl+D）">${icon('copy')}</button>
        <button class="ibtn" type="button" data-a="del" aria-label="削除" title="削除（Delete）">${icon('trash')}</button>
      </div>
      <div class="tg" role="group" aria-label="表示">
        <button class="ibtn" type="button" data-a="zoomout" aria-label="縮小" title="縮小（Ctrl+ホイール）">${icon('zoomOut')}</button>
        <button class="ibtn" type="button" data-a="zoomin" aria-label="拡大" title="拡大">${icon('zoomIn')}</button>
        <button class="ibtn tog is-on" type="button" data-a="follow" aria-pressed="true" aria-label="再生位置を追う" title="再生位置を追う">${icon('follow')}</button>
      </div>
      <div class="tg tg--right">
        <button class="btn btn--sm tog" type="button" data-a="monitor" aria-pressed="false" title="入力した音を、選んだオーディオトラックのアンプ越しに聞く">${icon('headphones')}<span>入力モニター</span></button>
        <button class="btn btn--sm tog" type="button" data-a="typing" aria-pressed="false" title="PC のキーボード（A〜K）で弾く">${icon('keyboard')}<span>鍵盤入力</span></button>
      </div>
    </div>
    <div class="st-main">
      <div class="st-heads">
        <div class="st-corner"><span>TRACKS</span></div>
        <div class="st-heads-clip"><div class="st-heads-inner"></div></div>
      </div>
      <div class="st-tl" tabindex="0" aria-label="タイムライン（クリップの移動・端で長さ調整・ダブルクリックで編集）">
        <canvas class="tl-c"></canvas><canvas class="tl-o"></canvas>
        <div class="st-drop" aria-hidden="true"><span>${icon('wave')}</span>音声ファイルを離すと読み込みます</div>
      </div>
    </div>
    <div class="st-dock">
      <div class="dock-grip" role="separator" aria-orientation="horizontal" aria-label="下段の高さを変える" tabindex="0"></div>
      <div class="dock-bar">
        <div class="seg dock-tabs" role="tablist">
          <button class="seg-b" type="button" role="tab" data-dock="mixer">${icon('sliders')}<span>ミキサー</span></button>
          <button class="seg-b" type="button" role="tab" data-dock="roll">${icon('piano')}<span>ピアノロール</span></button>
        </div>
        <div class="dock-title"></div>
        <button class="ibtn" type="button" data-a="dockfold" aria-label="下段をたたむ">${icon('chevronD')}</button>
      </div>
      <div class="dock-body">
        <div class="dock-pane" data-pane="mixer" role="tabpanel"></div>
        <div class="dock-pane" data-pane="roll" role="tabpanel"></div>
      </div>
    </div>
  </div>`;
  tl = $('.st-tl', el);
  cv = $('.tl-c', el); g = cv.getContext('2d');
  ov = $('.tl-o', el); og = ov.getContext('2d');
  headsInner = $('.st-heads-inner', el);
  dockBody = $('.dock-body', el);
  mixer = mountMixer($('[data-pane=mixer]', el), { go });
  roll = mountRoll($('[data-pane=roll]', el), { onTitle: (t) => { $('.dock-title', el).textContent = t; } });
  $('[data-a=snap]', el).value = String(settings.get('snap'));

  // ツールバー
  el.querySelector('.st-toolbar').addEventListener('click', (e) => {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    const a = b.dataset.a;
    if (a === 'add') addMenu(b);
    else if (a === 'split') splitAtPlayhead();
    else if (a === 'dup') duplicateSel();
    else if (a === 'del') deleteSel();
    else if (a === 'zoomin') zoomAt(V.w / 2, 1.35);
    else if (a === 'zoomout') zoomAt(V.w / 2, 1 / 1.35);
    else if (a === 'follow') { V.follow = !V.follow; setTog(b, V.follow); }
    else if (a === 'monitor') toggleMonitor();
    else if (a === 'typing') { settings.set('typing', !settings.get('typing')); refreshTools(); }
  });
  $('[data-a=snap]', el).addEventListener('change', (e) => { settings.set('snap', parseFloat(e.target.value)); });

  // 下段
  $$('[data-dock]', el).forEach((b) => b.addEventListener('click', () => setDock(b.dataset.dock)));
  $('[data-a=dockfold]', el).addEventListener('click', () => {
    const st = $('.studio', el);
    st.classList.toggle('dock-folded');
    resize();
  });
  dockResize($('.dock-grip', el), $('.st-dock', el));
  setDock(settings.get('dock') || 'mixer');

  bindTimeline();
  new ResizeObserver(() => resize()).observe(tl);
  bus.on('project', () => { renderHeads(); dirty = true; });
  bus.on('project-soft', () => { dirty = true; updateHeadValues(); });
  bus.on('project-open', () => { V.sx = 0; V.sy = 0; renderHeads(); dirty = true; roll.close(); });
  bus.on('select', () => { renderHeads(); dirty = true; });
  bus.on('transport', () => { dirty = true; });
  bus.on('rec-progress', () => { dirty = true; });
  bus.on('io', refreshTools);
  bus.on('monitor', refreshTools);

  studioApi.openRoll = (id) => { setDock('roll'); roll.open(id); };
  studioApi.splitAtPlayhead = splitAtPlayhead;
  studioApi.duplicateSel = duplicateSel;
  studioApi.deleteSel = deleteSel;
  studioApi.copySel = copySel;
  studioApi.paste = paste;
  studioApi.selectAll = () => { for (const t of state.project.tracks) for (const c of t.clips) state.sel.add(c.id); dirty = true; };
  studioApi.reveal = (b) => { if (b < V.sx || b > V.sx + V.w / V.ppb) { V.sx = Math.max(0, b - 2); dirty = true; } };
  refreshTools();
  return {
    show() { resize(); renderHeads(); mixer.render(); refreshTools(); },
    frame,
  };
}

function setTog(b, on) { b.classList.toggle('is-on', !!on); b.setAttribute('aria-pressed', String(!!on)); }
function refreshTools() {
  if (!rootEl) return;
  setTog($('[data-a=monitor]', rootEl), settings.get('monitor'));
  setTog($('[data-a=typing]', rootEl), settings.get('typing'));
}
async function toggleMonitor() {
  const on = !settings.get('monitor');
  if (on && !io.ready) {
    try { await io.open(); toast('入力を開きました（ヘッドホン推奨：スピーカーだとハウリングします）', 'info', 4200); }
    catch (e) { toast(inputError(e), 'error', 6000); return; }
  }
  settings.set('monitor', on);
  engine.updateMonitor();
  refreshTools();
  if (on && !engine.monTarget) toast('オーディオトラックを選ぶか「●」で録音待機にすると、そのトラックのアンプ越しに聞こえます', 'info', 4200);
}

function setDock(which) {
  settings.set('dock', which);
  $$('[data-dock]', rootEl).forEach((b) => { const on = b.dataset.dock === which; b.classList.toggle('is-on', on); b.setAttribute('aria-selected', String(on)); });
  $$('.dock-pane', rootEl).forEach((p) => { p.hidden = p.dataset.pane !== which; });
  $('.studio', rootEl).classList.remove('dock-folded');
  if (which === 'mixer') { mixer.render(); $('.dock-title', rootEl).textContent = ''; }
  else roll.refresh();
  resize();
}

function dockResize(grip, dock) {
  const apply = (hgt) => { dock.style.setProperty('--dock-h', hgt + 'px'); settings.set('dockH', hgt); };
  apply(settings.get('dockH'));
  let sy = 0, sh = 0;
  grip.addEventListener('pointerdown', (e) => { sy = e.clientY; sh = dock.getBoundingClientRect().height; grip.setPointerCapture(e.pointerId); });
  grip.addEventListener('pointermove', (e) => { if (grip.hasPointerCapture(e.pointerId)) { apply(clamp(sh + (sy - e.clientY), 150, innerHeight * 0.65)); resize(); } });
  grip.addEventListener('keydown', (e) => {
    const cur = settings.get('dockH');
    if (e.key === 'ArrowUp') { apply(clamp(cur + 20, 150, innerHeight * 0.65)); resize(); e.preventDefault(); }
    if (e.key === 'ArrowDown') { apply(clamp(cur - 20, 150, innerHeight * 0.65)); resize(); e.preventDefault(); }
  });
}

function addMenu(anchor) {
  const fileIn = h('input', { type: 'file', accept: 'audio/*', multiple: true, hidden: true });
  fileIn.addEventListener('change', () => importFiles([...fileIn.files], null, null));
  document.body.append(fileIn);
  setTimeout(() => fileIn.remove(), 60000);
  menu(anchor, [
    { label: 'グランドピアノ', icon: 'piano', onClick: () => addTrack('inst', 'piano') },
    { label: 'アコースティックギター', icon: 'guitar', onClick: () => addTrack('inst', 'guitar') },
    { label: 'エレキギター（アンプ付き）', icon: 'eguitar', onClick: () => addTrack('inst', 'eguitar') },
    { label: 'エレキベース', icon: 'bass', onClick: () => addTrack('inst', 'bass') },
    '-',
    { label: 'オーディオ（マイク・ギター入力）', icon: 'mic', onClick: () => addTrack('audio') },
    { label: '音声ファイルを読み込む', icon: 'download', onClick: () => fileIn.click() },
  ]);
}

// ── トラックヘッダ ──
function renderHeads() {
  const p = state.project;
  if (!p || !headsInner) return;
  TH = innerWidth < 720 ? 72 : 84;
  rootEl.style.setProperty('--th', TH + 'px');
  headsInner.replaceChildren(...p.tracks.map((t, i) => head(t, i)));
  if (!p.tracks.length) headsInner.append(h('div', { class: 'th-empty' }, '「＋ トラック」から楽器かオーディオを足してください'));
  updateHeadValues();
}

const headMeters = new Map();
function head(t) {
  const sel = t.id === state.selTrack;
  const el = h('div', { class: 'th' + (sel ? ' is-sel' : '') + (t.kind === 'audio' ? ' th--audio' : ''), style: `--tc:${t.color}`, 'data-id': t.id, role: 'group', 'aria-label': t.name });
  const ic = h('button', { class: 'th-icon', type: 'button', 'aria-label': t.kind === 'inst' ? '楽器を変える' : 'オーディオトラック', title: t.kind === 'inst' ? INST_INFO[t.inst].name : 'オーディオ（入力・読み込み）', html: icon(t.kind === 'inst' ? INST_INFO[t.inst].icon : 'wave') });
  if (t.kind === 'inst') ic.addEventListener('click', (e) => { e.stopPropagation(); instMenu(ic, t); });
  const name = h('input', { class: 'th-name', value: t.name, 'aria-label': 'トラック名', maxlength: '40', spellcheck: 'false' });
  name.addEventListener('change', () => edit((p) => { p.tracks.find((x) => x.id === t.id).name = name.value.trim() || t.name; }));
  name.addEventListener('keydown', (e) => { if (e.key === 'Enter') name.blur(); e.stopPropagation(); });
  const tb = (cls, label, title, on, fn) => {
    const b = h('button', { class: 'th-b ' + cls + (on ? ' is-on' : ''), type: 'button', 'aria-pressed': String(!!on), 'aria-label': title, title }, label);
    b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
    return b;
  };
  const fxCount = t.rig.pedals.filter((x) => x.on).length;
  const rigLabel = (t.rig.amp.on ? 'AMP' : 'FX') + (fxCount ? ' ' + fxCount : '');
  const btns = h('div', { class: 'th-btns' },
    tb('th-mute', 'M', 'ミュート', t.mute, () => edit((p) => { const x = p.tracks.find((y) => y.id === t.id); x.mute = !x.mute; })),
    tb('th-solo', 'S', 'ソロ', t.solo, () => edit((p) => { const x = p.tracks.find((y) => y.id === t.id); x.solo = !x.solo; })),
    tb('th-arm', '●', '録音待機', t.arm, () => toggleArm(t)),
    tb('th-rig', rigLabel, 'アンプ・エフェクト', t.rig.amp.on || fxCount > 0, () => { selectTrack(t.id); goFn('rig'); }),
    tb('th-more', '⋯', 'その他', false, () => trackMenu(btns.lastChild, t)));
  const vol = new Knob({ min: -60, max: 6, value: clamp(gainToDb(t.vol), -60, 6), def: gainToDb(0.8), size: 30, skin: 'black', label: '', unit: 'dB',
    format: (v) => (v <= -59.9 ? '-∞' : (v > 0 ? '+' : '') + v.toFixed(1)) + ' dB',
    onStart: () => begin(),
    onInput: (v) => { const x = state.project.tracks.find((y) => y.id === t.id); x.vol = v <= -59.9 ? 0 : dbToGain(v); engine.syncTrack(x); },
    onChange: () => end() });
  vol.el.classList.add('th-vol');
  vol.el.setAttribute('aria-label', t.name + ' の音量');
  const m = meterBar(true);
  headMeters.set(t.id, m);
  el.append(h('i', { class: 'th-color', 'aria-hidden': 'true' }), ic, h('div', { class: 'th-main' }, name, btns), h('div', { class: 'th-side' }, vol.el, m));
  el.addEventListener('pointerdown', (e) => { if (e.target.closest('input,button,.knob')) return; selectTrack(t.id); });
  return el;
}
function updateHeadValues() {}

async function toggleArm(t) {
  const willArm = !t.arm;
  if (willArm && t.kind === 'audio' && !io.ready) {
    try { await io.open(); toast(`入力「${io.info.label}」を開きました`, 'ok'); }
    catch (e) { toast(inputError(e), 'error', 6000); }
  }
  edit((p) => { const x = p.tracks.find((y) => y.id === t.id); x.arm = willArm; });
  selectTrack(t.id);
}

function instMenu(anchor, t) {
  menu(anchor, Object.entries(INST_INFO).map(([k, v]) => ({
    label: v.name, icon: v.icon, active: t.inst === k,
    onClick: () => edit((p) => { const x = p.tracks.find((y) => y.id === t.id); const wasDefault = Object.values(INST_INFO).some((i) => i.short === x.name || i.name === x.name); x.inst = k; if (wasDefault) x.name = v.short; }),
  })));
}

function trackMenu(anchor, t) {
  menu(anchor, [
    { label: '名前を変える', icon: 'edit', onClick: async () => { const n = await promptBox('トラック名', t.name); if (n) edit((p) => { p.tracks.find((y) => y.id === t.id).name = n; }); } },
    { label: '色を変える', icon: 'palette', onClick: () => colorMenu(anchor, t) },
    { label: '複製する', icon: 'copy', onClick: () => duplicateTrack(t.id) },
    { label: '上へ', icon: 'chevronU', onClick: () => moveTrack(t.id, -1) },
    { label: '下へ', icon: 'chevronD', onClick: () => moveTrack(t.id, 1) },
    '-',
    { label: '削除する', icon: 'trash', danger: true, onClick: async () => { if (!t.clips.length || await confirmBox(`「${t.name}」とクリップ ${t.clips.length} 個を削除します（元に戻すで戻せます）`, { ok: '削除', danger: true })) removeTrack(t.id); } },
  ]);
}
function colorMenu(anchor, t) {
  menu(anchor, TRACK_COLORS.map((c) => ({ label: '●　' + c, active: t.color === c, onClick: () => edit((p) => { p.tracks.find((y) => y.id === t.id).color = c; }) })));
  document.querySelectorAll('.pop .menu-item .menu-label').forEach((el) => { const c = el.textContent.slice(2); el.innerHTML = `<i class="swatch" style="background:${c}"></i>`; });
}
function moveTrack(id, d) {
  edit((p) => {
    const i = p.tracks.findIndex((x) => x.id === id);
    const j = clamp(i + d, 0, p.tracks.length - 1);
    if (i === j) return;
    const [t] = p.tracks.splice(i, 1);
    p.tracks.splice(j, 0, t);
  });
}

// ── タイムライン ──
function resize() {
  if (!tl) return;
  const r = tl.getBoundingClientRect();
  const dpr = Math.min(2, devicePixelRatio || 1);
  V.w = Math.max(1, Math.floor(r.width)); V.h = Math.max(1, Math.floor(r.height)); V.dpr = dpr;
  for (const c of [cv, ov]) {
    c.width = Math.round(V.w * dpr); c.height = Math.round(V.h * dpr);
    c.style.width = V.w + 'px'; c.style.height = V.h + 'px';
  }
  clampScroll();
  dirty = true;
}
const maxSy = () => Math.max(0, state.project.tracks.length * TH + 40 - (V.h - RULER_H));
function clampScroll() { if (!state.project) return; V.sy = clamp(V.sy, 0, maxSy()); V.sx = Math.max(0, V.sx); }
const xOf = (b) => (b - V.sx) * V.ppb;
const bOf = (x) => V.sx + x / V.ppb;

function zoomAt(x, f) {
  const b = bOf(x);
  V.ppb = clamp(V.ppb * f, 4, 280);
  V.sx = Math.max(0, b - x / V.ppb);
  settings.set('zoom', V.ppb);
  dirty = true;
}

function rr(gc, x, y, w, hh, r) {
  gc.beginPath();
  if (gc.roundRect) gc.roundRect(x, y, w, hh, r);
  else gc.rect(x, y, w, hh);
}
function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function draw() {
  const p = state.project;
  if (!p) return;
  const W = V.w, H = V.h;
  g.setTransform(V.dpr, 0, 0, V.dpr, 0, 0);
  g.fillStyle = '#0a0c10';
  g.fillRect(0, 0, W, H);
  const bb = barBeats(p), spb = 60 / p.bpm;
  const b0 = V.sx, b1 = bOf(W);
  // レーン
  p.tracks.forEach((t, i) => {
    const y = RULER_H + i * TH - V.sy;
    if (y > H || y + TH < RULER_H) return;
    g.fillStyle = t.id === state.selTrack ? 'rgba(214,177,108,.055)' : i % 2 ? '#0d1014' : '#0b0d11';
    g.fillRect(0, y, W, TH);
    g.fillStyle = 'rgba(255,255,255,.045)';
    g.fillRect(0, y + TH - 1, W, 1);
    if (t.arm) { g.fillStyle = 'rgba(255,61,61,.05)'; g.fillRect(0, y, W, TH); }
  });
  // グリッド
  let sub = V.ppb > 110 ? 0.25 : V.ppb > 50 ? 0.5 : V.ppb > 14 ? 1 : bb;
  let barEvery = 1;
  while (bb * barEvery * V.ppb < 9) barEvery *= 2;
  if (sub === bb) sub = bb * barEvery;
  const lanesBottom = Math.min(H, RULER_H + p.tracks.length * TH - V.sy);
  for (let b = Math.floor(b0 / sub) * sub; b < b1; b += sub) {
    const x = Math.round(xOf(b)) + 0.5;
    const isBar = Math.abs(b / bb - Math.round(b / bb)) < 1e-6;
    const isBeat = Math.abs(b - Math.round(b)) < 1e-6;
    g.fillStyle = isBar ? 'rgba(255,255,255,.09)' : isBeat ? 'rgba(255,255,255,.04)' : 'rgba(255,255,255,.02)';
    g.fillRect(x - 0.5, RULER_H, 1, Math.max(0, lanesBottom - RULER_H));
  }
  // ループ範囲
  if (p.loop.on) {
    const x0 = xOf(p.loop.start), x1 = xOf(p.loop.end);
    g.fillStyle = 'rgba(214,177,108,.045)';
    g.fillRect(x0, RULER_H, x1 - x0, H - RULER_H);
  }
  // クリップ
  g.save();
  g.beginPath(); g.rect(0, RULER_H, W, H - RULER_H); g.clip();
  p.tracks.forEach((t, i) => {
    const y = RULER_H + i * TH - V.sy;
    if (y > H || y + TH < RULER_H) return;
    for (const c of t.clips) {
      const ce = clipEnd(t, c, p);
      if (ce < b0 || c.start > b1) continue;
      drawClip(t, c, xOf(c.start), xOf(ce), y + 4, TH - 9, spb);
    }
  });
  drawRecording(p, spb);
  g.restore();
  drawRuler(p, bb, b0, b1, barEvery);
}

function drawClip(t, c, x0, x1, y, hh, spb) {
  const sel = state.sel.has(c.id);
  const w = Math.max(3, x1 - x0);
  const col = t.color;
  const grd = g.createLinearGradient(0, y, 0, y + hh);
  grd.addColorStop(0, hexA(col, t.mute ? 0.12 : 0.32));
  grd.addColorStop(1, hexA(col, t.mute ? 0.06 : 0.16));
  rr(g, x0 + 0.5, y + 0.5, w - 1, hh - 1, 6);
  g.fillStyle = grd; g.fill();
  g.lineWidth = sel ? 1.6 : 1;
  g.strokeStyle = sel ? '#f3dca6' : hexA(col, 0.75);
  g.stroke();
  if (sel) { g.save(); g.shadowColor = 'rgba(243,220,166,.55)'; g.shadowBlur = 10; g.stroke(); g.restore(); }
  // 見出し
  g.save();
  rr(g, x0 + 0.5, y + 0.5, w - 1, hh - 1, 6); g.clip();
  g.fillStyle = hexA(col, t.mute ? 0.25 : 0.62);
  g.fillRect(x0, y, w, 16);
  if (w > 24) {
    g.fillStyle = '#0b0b0c';
    g.font = '600 10.5px Montserrat, "Noto Sans JP", sans-serif';
    g.textBaseline = 'middle';
    g.fillText(c.name || '', x0 + 7, y + 8.5, w - 12);
  }
  const by = y + 18, bh = hh - 21;
  if (t.kind === 'audio') {
    const a = engine.audio.get(c.audioId);
    if (a) drawWave(a, c, x0, x1, by, bh, spb, hexA(col, t.mute ? 0.35 : 0.95));
    else { g.fillStyle = 'rgba(255,255,255,.25)'; g.font = '11px sans-serif'; g.fillText('音声を読み込み中…', x0 + 8, by + bh / 2); }
  } else if (c.notes.length) {
    let lo = 127, hi = 0;
    for (const n of c.notes) { if (n.p < lo) lo = n.p; if (n.p > hi) hi = n.p; }
    lo -= 2; hi += 2;
    const nh = clamp(bh / (hi - lo + 1), 1.5, 5);
    g.fillStyle = hexA(col, t.mute ? 0.4 : 1);
    for (const n of c.notes) {
      if (n.t < 0 || n.t >= c.len) continue;
      const nx = x0 + n.t * V.ppb;
      if (nx > V.w || nx + n.d * V.ppb < 0) continue;
      const ny = by + bh - ((n.p - lo + 1) / (hi - lo + 1)) * bh;
      g.fillRect(nx, ny, Math.max(1.5, Math.min(n.d, c.len - n.t) * V.ppb - 1), nh);
    }
  }
  // ループ再生用の区切り
  g.restore();
}

function drawWave(a, c, x0, x1, y, hh, spb, color) {
  const { data, step } = a.peaks;
  const n = data.length / 2;
  const sr = a.buffer.sampleRate;
  const mid = y + hh / 2, amp = (hh / 2) * 0.95 * Math.min(2, c.gain ?? 1);
  const secPerPx = spb / V.ppb;
  const s = Math.max(Math.floor(x0), 0), e = Math.min(Math.ceil(x1), V.w);
  g.fillStyle = color;
  g.beginPath();
  for (let px = s; px < e; px++) {
    const t = c.offset + (px - x0) * secPerPx;
    const i0 = Math.floor((t * sr) / step);
    const i1 = Math.max(i0 + 1, Math.floor(((t + secPerPx) * sr) / step));
    let mn = 0, mx = 0;
    for (let i = Math.max(0, i0); i < i1 && i < n; i++) { const a0 = data[2 * i], a1 = data[2 * i + 1]; if (a0 < mn) mn = a0; if (a1 > mx) mx = a1; }
    const top = mid - mx * amp, hgt = Math.max(1, (mx - mn) * amp);
    g.rect(px, top, 1, hgt);
  }
  g.fill();
  g.fillStyle = 'rgba(255,255,255,.08)';
  g.fillRect(Math.max(x0, 0), mid, Math.min(x1, V.w) - Math.max(x0, 0), 1);
}

function drawRecording(p, spb) {
  const T = engine.T;
  if (!T.recording || !T.rec) return;
  const R = T.rec;
  const now = Math.max(R.startBeat, engine.beatNow());
  const x0 = xOf(R.startBeat), x1 = xOf(now);
  const tracks = [...R.audio, ...R.inst];
  for (const id of tracks) {
    const i = p.tracks.findIndex((t) => t.id === id);
    if (i < 0) continue;
    const y = RULER_H + i * TH - V.sy + 4, hh = TH - 9;
    rr(g, x0, y, Math.max(2, x1 - x0), hh, 6);
    g.fillStyle = 'rgba(255,61,61,.16)'; g.fill();
    g.strokeStyle = 'rgba(255,80,80,.9)'; g.lineWidth = 1.2; g.stroke();
    g.fillStyle = 'rgba(255,80,80,.9)';
    g.fillRect(x0, y, Math.max(2, x1 - x0), 16);
    g.fillStyle = '#160303';
    g.font = '700 10px Montserrat, sans-serif';
    g.fillText('● REC', x0 + 6, y + 9);
    if (R.audio.includes(id) && R.livePeaks.length) {
      const sr = engine.ctx.sampleRate;
      const pxPerPeak = (512 / sr / spb) * V.ppb;
      const mid = y + 18 + (hh - 21) / 2, amp = (hh - 21) / 2;
      const off = engine.latencyComp() / spb * V.ppb;
      g.fillStyle = 'rgba(255,170,160,.95)';
      g.beginPath();
      const startPx = x0 - off;
      for (let k = 0; k < R.livePeaks.length; k++) {
        const x = startPx + k * pxPerPeak;
        if (x < x0 || x > V.w) continue;
        const v = R.livePeaks[k];
        g.rect(x, mid - v * amp, Math.max(1, pxPerPeak), Math.max(1, v * amp * 2));
      }
      g.fill();
    }
    if (R.inst.includes(id)) {
      const all = [...R.notes, ...R.open.values()];
      g.fillStyle = 'rgba(255,190,180,.95)';
      for (const n of all) {
        const nx = xOf(n.b), nw = (n.d != null ? n.d : now - n.b) * V.ppb;
        const ny = y + 18 + (hh - 24) * (1 - (n.p - 24) / 72);
        g.fillRect(nx, ny, Math.max(2, nw), 3);
      }
    }
  }
}

function drawRuler(p, bb, b0, b1, barEvery) {
  const W = V.w;
  const grd = g.createLinearGradient(0, 0, 0, RULER_H);
  grd.addColorStop(0, '#22262d'); grd.addColorStop(1, '#16191e');
  g.fillStyle = grd;
  g.fillRect(0, 0, W, RULER_H);
  g.fillStyle = 'rgba(255,255,255,.06)';
  g.fillRect(0, 0, W, 1);
  g.font = '600 10.5px "JetBrains Mono", monospace';
  g.textBaseline = 'middle';
  let labelEvery = barEvery;
  while (bb * labelEvery * V.ppb < 38) labelEvery *= 2;
  const firstBar = Math.floor(b0 / bb);
  for (let k = firstBar; k * bb < b1; k++) {
    if (k < 0) continue;
    const x = Math.round(xOf(k * bb)) + 0.5;
    if (k % barEvery === 0) {
      g.fillStyle = k % labelEvery === 0 ? 'rgba(236,230,218,.55)' : 'rgba(236,230,218,.2)';
      g.fillRect(x - 0.5, k % labelEvery === 0 ? 6 : 16, 1, RULER_H - 14 - (k % labelEvery === 0 ? 6 : 16));
    }
    if (k % labelEvery === 0) {
      g.fillStyle = 'rgba(236,230,218,.75)';
      g.fillText(String(k + 1), x + 4, 13);
    }
  }
  // ループの帯
  const ly = RULER_H - 12;
  g.fillStyle = 'rgba(0,0,0,.35)';
  g.fillRect(0, ly, W, 10);
  const x0 = xOf(p.loop.start), x1 = xOf(p.loop.end);
  const lg = g.createLinearGradient(0, ly, 0, ly + 10);
  if (p.loop.on) { lg.addColorStop(0, '#f3dca6'); lg.addColorStop(1, '#b38a45'); }
  else { lg.addColorStop(0, 'rgba(243,220,166,.28)'); lg.addColorStop(1, 'rgba(179,138,69,.2)'); }
  rr(g, x0, ly + 1, Math.max(2, x1 - x0), 8, 3);
  g.fillStyle = lg; g.fill();
  g.fillStyle = 'rgba(0,0,0,.5)';
  g.fillRect(0, RULER_H - 1, W, 1);
}

let lastOverlayX = -1;
let lastB = -1;
function frame() {
  const p = state.project;
  if (!p || !V.w) return;
  const T = engine.T;
  const b = engine.beatNow();
  // 再生中は追いかける。止まっていても位置が飛んだ（先頭へ・コード書き込みで進んだ等）ら見える所へ
  const jumped = !T.playing && b !== lastB;
  lastB = b;
  if ((T.playing || jumped) && V.follow) {
    const x = xOf(b);
    if (x > V.w * 0.88 || x < 0) { V.sx = Math.max(0, b - (V.w * 0.12) / V.ppb); dirty = true; }
  }
  if (T.recording) dirty = true;
  if (dirty) { dirty = false; draw(); }
  // 再生ヘッド
  const x = Math.round(xOf(b)) + 0.5;
  og.setTransform(V.dpr, 0, 0, V.dpr, 0, 0);
  og.clearRect(0, 0, V.w, V.h);
  if (x >= -2 && x <= V.w + 2) {
    const col = T.recording ? '#ff5a4f' : '#f3dca6';
    og.save();
    og.shadowColor = col; og.shadowBlur = T.playing ? 12 : 6;
    og.fillStyle = col;
    og.fillRect(x - 0.5, RULER_H - 2, 1.2, V.h);
    og.restore();
    og.fillStyle = col;
    og.beginPath(); og.moveTo(x - 6, 2); og.lineTo(x + 6, 2); og.lineTo(x + 6, 10); og.lineTo(x, 17); og.lineTo(x - 6, 10); og.closePath(); og.fill();
  }
  lastOverlayX = x;
  // メーター
  for (const t of p.tracks) {
    const m = headMeters.get(t.id);
    const s = engine.strips.get(t.id);
    if (m && s) m.update(s.peak());
  }
  mixer.frame();
  roll.frame();
}

// ── 操作 ──
function local(e) { const r = tl.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
function hitClip(t, ti, x, y) {
  const p = state.project;
  const ly = RULER_H + ti * TH - V.sy;
  if (y < ly + 3 || y > ly + TH - 4) return null;
  for (let i = t.clips.length - 1; i >= 0; i--) {
    const c = t.clips[i];
    const x0 = xOf(c.start), x1 = xOf(clipEnd(t, c, p));
    if (x >= x0 - 2 && x <= x1 + 2) {
      const edge = Math.min(8, (x1 - x0) / 4);
      const part = x - x0 < edge ? 'l' : x1 - x < edge ? 'r' : 'm';
      return { c, part };
    }
  }
  return null;
}

function bindTimeline() {
  const pointers = new Map();
  let pinch = null;
  tl.addEventListener('pointerdown', (e) => {
    if (e.button === 2) return;
    tl.focus({ preventScroll: true });
    const { x, y } = local(e);
    pointers.set(e.pointerId, { x, y });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), ppb: V.ppb, cx: (a.x + b.x) / 2 };
      return;
    }
    const p = state.project;
    if (y < RULER_H) { if (y >= RULER_H - 14) loopDrag(e, x); else scrub(e, x); return; }
    const ti = Math.floor((y - RULER_H + V.sy) / TH);
    const t = p.tracks[ti];
    if (t && state.selTrack !== t.id) selectTrack(t.id);
    const hit = t ? hitClip(t, ti, x, y) : null;
    if (hit) clipDrag(e, t, hit);
    else { if (!e.shiftKey && state.sel.size) { state.sel.clear(); dirty = true; bus.emit('clip-select'); } panDrag(e); }
  });
  const up = (e) => { pointers.delete(e.pointerId); if (pointers.size < 2) pinch = null; };
  tl.addEventListener('pointerup', up);
  tl.addEventListener('pointercancel', up);
  tl.addEventListener('pointermove', (e) => {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, local(e));
    if (pinch && pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const target = clamp(pinch.ppb * (d / pinch.d), 4, 280);
      zoomAt(pinch.cx, target / V.ppb);
      return;
    }
    if (e.buttons) return;
    // カーソル形状
    const { x, y } = local(e);
    let cur = 'default';
    if (y < RULER_H) cur = y >= RULER_H - 14 ? 'ew-resize' : 'text';
    else {
      const ti = Math.floor((y - RULER_H + V.sy) / TH);
      const t = state.project?.tracks[ti];
      const hit = t && hitClip(t, ti, x, y);
      if (hit) cur = hit.part === 'm' ? 'grab' : 'ew-resize';
    }
    tl.style.cursor = cur;
  });
  tl.addEventListener('wheel', (e) => {
    e.preventDefault();
    const { x } = local(e);
    if (e.ctrlKey || e.metaKey) zoomAt(x, Math.exp(-e.deltaY * 0.0022));
    else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) V.sx = Math.max(0, V.sx + (e.deltaX || e.deltaY) / V.ppb);
    else { V.sy = clamp(V.sy + e.deltaY, 0, maxSy()); syncHeads(); }
    dirty = true;
  }, { passive: false });
  tl.addEventListener('dblclick', (e) => {
    const { x, y } = local(e);
    if (y < RULER_H) return;
    const p = state.project;
    const ti = Math.floor((y - RULER_H + V.sy) / TH);
    const t = p.tracks[ti];
    if (!t) return;
    const hit = hitClip(t, ti, x, y);
    if (hit) {
      if (t.kind === 'inst') studioApi.openRoll(hit.c.id);
      else promptBox('クリップ名', hit.c.name).then((n) => { if (n) edit(() => { findClip(hit.c.id).c.name = n; }); });
      return;
    }
    if (t.kind === 'inst') {
      const bb = barBeats(p);
      const s = Math.floor(bOf(x) / bb) * bb;
      const id = uid('clp');
      edit((pp) => { pp.tracks[ti].clips.push({ id, start: s, len: bb, notes: [], name: 'MIDI' }); });
      state.sel.clear(); state.sel.add(id);
      studioApi.openRoll(id);
    }
  });
  tl.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const { x, y } = local(e);
    const p = state.project;
    const ti = Math.floor((y - RULER_H + V.sy) / TH);
    const t = p.tracks[ti];
    const hit = t && y > RULER_H ? hitClip(t, ti, x, y) : null;
    if (!hit) return;
    if (!state.sel.has(hit.c.id)) { state.sel.clear(); state.sel.add(hit.c.id); dirty = true; }
    const anchor = h('div', { style: `position:fixed;left:${e.clientX}px;top:${e.clientY}px;width:1px;height:1px` });
    document.body.append(anchor);
    menu(anchor, [
      t.kind === 'inst' ? { label: 'ピアノロールで編集', icon: 'piano', onClick: () => studioApi.openRoll(hit.c.id) } : null,
      { label: '名前を変える', icon: 'edit', onClick: () => promptBox('クリップ名', hit.c.name).then((n) => { if (n) edit(() => { findClip(hit.c.id).c.name = n; }); }) },
      { label: '再生位置で分割', icon: 'scissors', hint: 'S', onClick: splitAtPlayhead },
      { label: '複製', icon: 'copy', hint: 'Ctrl+D', onClick: duplicateSel },
      '-',
      { label: '削除', icon: 'trash', danger: true, hint: 'Del', onClick: deleteSel },
    ]);
    setTimeout(() => anchor.remove(), 30000);
  });
  // ファイルのドロップ
  const drop = $('.st-drop', rootEl);
  tl.addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); drop.classList.add('in'); } });
  tl.addEventListener('dragleave', () => drop.classList.remove('in'));
  tl.addEventListener('drop', (e) => {
    e.preventDefault();
    drop.classList.remove('in');
    const files = [...e.dataTransfer.files].filter((f) => f.type.startsWith('audio') || /\.(wav|mp3|m4a|aac|ogg|flac|aif|aiff|webm)$/i.test(f.name));
    if (!files.length) return;
    const { x, y } = local(e);
    const ti = Math.floor((y - RULER_H + V.sy) / TH);
    importFiles(files, state.project.tracks[ti], snapB(bOf(x)));
  });
}

function syncHeads() { headsInner.style.transform = `translateY(${-V.sy}px)`; }

function scrub(e, x) {
  const set = (xx, sh) => engine.setPos(Math.max(0, snapB(bOf(xx), sh || settings.get('snap') === -1)));
  set(x, e.shiftKey);
  tl.setPointerCapture(e.pointerId);
  const mv = (ev) => { const l = local(ev); if (!engine.T.playing) set(l.x, ev.shiftKey); };
  const up = (ev) => { tl.removeEventListener('pointermove', mv); tl.removeEventListener('pointerup', up); if (engine.T.playing) set(local(ev).x, ev.shiftKey); };
  tl.addEventListener('pointermove', mv);
  tl.addEventListener('pointerup', up);
}

function loopDrag(e, x) {
  const p = state.project;
  const L = p.loop;
  const bb = barBeats(p);
  const near = (b) => Math.abs(xOf(b) - x) < 8;
  const b = bOf(x);
  const mode = L.on && near(L.start) ? 'ls' : L.on && near(L.end) ? 'le' : L.on && b > L.start && b < L.end ? 'lm' : 'new';
  const sn = (v) => { const s = snapVal() || 1; return Math.max(0, Math.round(v / s) * s); };
  const s0 = L.start, e0 = L.end;
  const anchor = Math.floor(b / bb) * bb;
  let moved = false;
  begin();
  tl.setPointerCapture(e.pointerId);
  const mv = (ev) => {
    const bx = bOf(local(ev).x);
    moved = true;
    if (mode === 'new') { const v = Math.round(bx / bb) * bb; L.on = true; L.start = Math.min(anchor, v); L.end = Math.max(anchor + (v <= anchor ? bb : 0), v); if (L.end <= L.start) L.end = L.start + bb; }
    else if (mode === 'ls') L.start = Math.min(sn(bx), L.end - (snapVal() || 0.25));
    else if (mode === 'le') L.end = Math.max(sn(bx), L.start + (snapVal() || 0.25));
    else { const d = sn(bx - b + s0) - s0; L.start = Math.max(0, s0 + d); L.end = L.start + (e0 - s0); }
    dirty = true;
    bus.emit('project-soft');
  };
  const up = () => {
    tl.removeEventListener('pointermove', mv); tl.removeEventListener('pointerup', up);
    if (!moved && mode === 'new') { L.on = true; L.start = anchor; L.end = anchor + bb * 4; }
    end(true);
    engine.reanchor();
  };
  tl.addEventListener('pointermove', mv);
  tl.addEventListener('pointerup', up);
}

function panDrag(e) {
  const sx = V.sx, sy = V.sy;
  const x0 = e.clientX, y0 = e.clientY;
  tl.setPointerCapture(e.pointerId);
  let moved = false;
  const mv = (ev) => {
    if (ev.pointerType === 'mouse' && !ev.buttons) return;
    const dx = ev.clientX - x0, dy = ev.clientY - y0;
    if (!moved && Math.hypot(dx, dy) < 4) return;
    moved = true;
    V.sx = Math.max(0, sx - dx / V.ppb);
    V.sy = clamp(sy - dy, 0, maxSy());
    syncHeads();
    dirty = true;
    tl.style.cursor = 'grabbing';
  };
  const up = (ev) => {
    tl.removeEventListener('pointermove', mv); tl.removeEventListener('pointerup', up); tl.removeEventListener('pointercancel', up);
    tl.style.cursor = '';
    if (!moved && ev.type === 'pointerup') {
      // 空いた場所のクリック → 再生位置を移動（止まっているときだけ）
      if (!engine.T.playing) engine.setPos(Math.max(0, snapB(bOf(local(ev).x), ev.shiftKey)));
    }
  };
  tl.addEventListener('pointermove', mv);
  tl.addEventListener('pointerup', up);
  tl.addEventListener('pointercancel', up);
}

function clipDrag(e, t, hit) {
  const c = hit.c;
  if (e.shiftKey) { state.sel.has(c.id) ? state.sel.delete(c.id) : state.sel.add(c.id); }
  else if (!state.sel.has(c.id)) { state.sel.clear(); state.sel.add(c.id); }
  bus.emit('clip-select');
  dirty = true;
  const p = state.project;
  const spb = 60 / p.bpm;
  const items = [...state.sel].map((id) => findClip(id)).filter(Boolean).map(({ t: tt, c: cc }) => ({
    owner: tt, c: cc, ti: p.tracks.indexOf(tt), start: cc.start, len: cc.len, dur: cc.dur, offset: cc.offset,
    notes: cc.notes ? cc.notes.map((n) => ({ ...n })) : null,
    max: tt.kind === 'audio' ? (engine.audio.get(cc.audioId)?.buffer.duration ?? cc.offset + cc.dur) : Infinity,
  }));
  const anchor = items.find((it) => it.c === c);
  if (!anchor) return;
  const mode = hit.part;
  const x0 = e.clientX, y0 = e.clientY;
  let moved = false, duped = false;
  begin();
  tl.setPointerCapture(e.pointerId);
  tl.style.cursor = mode === 'm' ? 'grabbing' : 'ew-resize';
  const mv = (ev) => {
    const dxp = ev.clientX - x0, dy = ev.clientY - y0;
    if (!moved && Math.abs(dxp) < 3 && Math.abs(dy) < 3) return;
    moved = true;
    const dx = dxp / V.ppb;
    const free = ev.shiftKey;
    if (mode === 'm') {
      if (ev.altKey && !duped) {
        duped = true;
        for (const it of items) { const copy = JSON.parse(JSON.stringify({ ...it.c, start: it.start })); copy.id = uid('clp'); it.owner.clips.push(copy); }
      }
      const ns = Math.max(0, snapB(anchor.start + dx, free));
      const delta = ns - anchor.start;
      for (const it of items) it.c.start = Math.max(0, it.start + delta);
      if (items.length === 1) {
        const it = items[0];
        const target = p.tracks[clamp(it.ti + Math.round(dy / TH), 0, p.tracks.length - 1)];
        if (target && target !== it.owner && target.kind === it.owner.kind) {
          it.owner.clips = it.owner.clips.filter((x) => x !== it.c);
          target.clips.push(it.c);
          it.owner = target;
          if (state.selTrack !== target.id) { state.selTrack = target.id; engine.selTrack = target.id; }
        }
      }
    } else if (mode === 'l') {
      for (const it of items) {
        let ns = snapB(it.start + dx, free);
        if (it.owner.kind === 'audio') {
          ns = clamp(ns, it.start - it.offset / spb, it.start + it.dur / spb - 0.05);
          const d = ns - it.start;
          it.c.start = Math.max(0, ns); it.c.offset = Math.max(0, it.offset + d * spb); it.c.dur = it.dur - d * spb;
        } else {
          ns = clamp(ns, 0, it.start + it.len - 0.125);
          const d = ns - it.start;
          it.c.start = ns; it.c.len = it.len - d;
          it.c.notes = it.notes.map((n) => ({ ...n, t: +(n.t - d).toFixed(4) }));
        }
      }
    } else {
      for (const it of items) {
        if (it.owner.kind === 'audio') {
          const endB = snapB(it.start + it.dur / spb + dx, free);
          it.c.dur = clamp((endB - it.start) * spb, 0.05, it.max - it.offset);
        } else {
          const endB = snapB(it.start + it.len + dx, free);
          it.c.len = Math.max(0.125, endB - it.start);
        }
      }
    }
    dirty = true;
  };
  const up = () => {
    tl.removeEventListener('pointermove', mv); tl.removeEventListener('pointerup', up); tl.removeEventListener('pointercancel', up);
    tl.style.cursor = '';
    end(moved);
    if (moved) bus.emit('project');
  };
  tl.addEventListener('pointermove', mv);
  tl.addEventListener('pointerup', up);
  tl.addEventListener('pointercancel', up);
}

// ── 編集コマンド ──
function targetsAt(b) {
  const p = state.project;
  const ids = new Set();
  if (state.sel.size) { for (const id of state.sel) { const f = findClip(id); if (f && f.c.start < b && clipEnd(f.t, f.c, p) > b) ids.add(id); } }
  if (!ids.size) { const t = p.tracks.find((x) => x.id === state.selTrack); if (t) for (const c of t.clips) if (c.start < b && clipEnd(t, c, p) > b) ids.add(c.id); }
  return ids;
}
function splitAtPlayhead() {
  const b = engine.beatNow();
  const ids = targetsAt(b);
  if (!ids.size) { toast('再生位置にかかるクリップがありません', 'info'); return; }
  edit((p) => {
    const spb = 60 / p.bpm;
    for (const t of p.tracks) {
      const add = [];
      for (const c of t.clips) {
        if (!ids.has(c.id)) continue;
        const d = b - c.start;
        if (t.kind === 'audio') {
          const ds = d * spb;
          add.push({ ...c, id: uid('clp'), start: b, offset: c.offset + ds, dur: c.dur - ds });
          c.dur = ds;
        } else {
          add.push({ ...c, id: uid('clp'), start: b, len: c.len - d, notes: c.notes.filter((n) => n.t >= d).map((n) => ({ ...n, t: +(n.t - d).toFixed(4) })) });
          c.notes = c.notes.filter((n) => n.t < d).map((n) => ({ ...n, d: Math.min(n.d, d - n.t) }));
          c.len = d;
        }
      }
      t.clips.push(...add);
    }
  });
}
function duplicateSel() {
  if (!state.sel.size) return;
  const newIds = [];
  edit((p) => {
    for (const id of state.sel) {
      const f = findClip(id);
      if (!f) continue;
      const copy = JSON.parse(JSON.stringify(f.c));
      copy.id = uid('clp');
      copy.start = clipEnd(f.t, f.c, p);
      f.t.clips.push(copy);
      newIds.push(copy.id);
    }
  });
  state.sel = new Set(newIds);
  dirty = true;
}
function deleteSel() {
  if (!state.sel.size) return;
  const ids = new Set(state.sel);
  edit((p) => { for (const t of p.tracks) t.clips = t.clips.filter((c) => !ids.has(c.id)); });
  state.sel.clear();
  roll.closeIfGone();
}
function copySel() {
  if (!state.sel.size) return;
  const p = state.project;
  const items = [...state.sel].map(findClip).filter(Boolean);
  const min = Math.min(...items.map((x) => x.c.start));
  clipboard = items.map(({ t, c }) => ({ trackId: t.id, kind: t.kind, clip: JSON.parse(JSON.stringify({ ...c, start: c.start - min })) }));
  toast(`${clipboard.length} 個のクリップをコピーしました`, 'ok', 1500);
}
function paste() {
  if (!clipboard) return;
  const at = engine.beatNow();
  const ids = [];
  edit((p) => {
    for (const it of clipboard) {
      let t = p.tracks.find((x) => x.id === it.trackId);
      const sel = p.tracks.find((x) => x.id === state.selTrack);
      if (clipboard.length === 1 && sel && sel.kind === it.kind) t = sel;
      if (!t) continue;
      const c = JSON.parse(JSON.stringify(it.clip));
      c.id = uid('clp'); c.start += at;
      t.clips.push(c);
      ids.push(c.id);
    }
  });
  state.sel = new Set(ids);
  dirty = true;
}

async function importFiles(files, track, beat) {
  const p = state.project;
  let t = track && track.kind === 'audio' ? track : null;
  let at = beat ?? engine.beatNow();
  for (const f of files) {
    try {
      const ab = await f.arrayBuffer();
      const buf = await engine.ctx.decodeAudioData(ab);
      const id = uid('aud');
      engine.addAudio(id, buf);
      const ch = [];
      for (let i = 0; i < buf.numberOfChannels; i++) ch.push(buf.getChannelData(i).slice());
      await db.put('audio', { id, sr: buf.sampleRate, ch });
      edit((pp) => {
        let tr = t && pp.tracks.find((x) => x.id === t.id);
        if (!tr) {
          tr = { ...JSON.parse(JSON.stringify(pp.tracks.find((x) => x.kind === 'audio') || {})) };
          tr = null;
        }
        if (!tr) {
          const nt = { id: uid('trk'), kind: 'audio', inst: null, name: f.name.replace(/\.[^.]+$/, '').slice(0, 30), color: TRACK_COLORS[pp.tracks.length % TRACK_COLORS.length], vol: 0.8, pan: 0, mute: false, solo: false, arm: false, send: 0.05, rig: { pedals: [], amp: { on: false, model: 'clean', params: {}, bright: false }, cab: { on: false, model: '2x12', mic: 'center', level: 2 } }, clips: [] };
          pp.tracks.push(nt);
          tr = nt;
          t = nt;
        }
        tr.clips.push({ id: uid('clp'), audioId: id, start: at, offset: 0, dur: buf.duration, gain: 1, name: f.name.replace(/\.[^.]+$/, '') });
      });
      at += buf.duration / (60 / p.bpm);
      toast(`「${f.name}」を読み込みました`, 'ok');
    } catch (e) {
      console.error(e);
      toast(`「${f.name}」を読み込めませんでした`, 'error');
    }
  }
}

export function markDirty() { dirty = true; }
