// 上部：曲名・トランスポート・表示窓（位置/BPM/拍子/キー）・VU・書き出し
import { h, $, bus, settings, clamp, fmtTime, toast, downloadBlob } from '../util.js';
import { icon, medallion } from '../ui/icons.js';
import { popover, modal, menu } from '../ui/overlay.js';
import { VU } from '../ui/vu.js';
import { engine } from '../audio/engine.js';
import { state, edit, begin, end, undo, redo, barBeats } from '../project.js';
import { KEY_NAMES } from '../theory.js';
import { exportProject, projectEndBeat } from '../audio/export.js';

let els = {};
let vuL, vuR;

export function mountTopbar(root, { go }) {
  root.innerHTML = `
  <div class="tb-cheek tb-cheek--l" aria-hidden="true"></div>
  <div class="tb-inner">
    <div class="tb-brand"><span class="brand-mark">AURUM</span><span class="brand-tag">STUDIO</span></div>
    <button class="tb-song" type="button" aria-label="ライブラリを開く"><span class="tb-medal"></span><span class="tb-song-text"><b class="tb-song-name"></b><small class="tb-song-meta"></small></span></button>
    <div class="tb-transport" role="group" aria-label="トランスポート">
      <button class="tbtn" data-act="rewind" type="button" aria-label="先頭へ戻る" title="先頭へ（Home）">${icon('rewind')}</button>
      <button class="tbtn tbtn--play" data-act="play" type="button" aria-label="再生" title="再生 / 停止（Space）">${icon('play')}</button>
      <button class="tbtn" data-act="stop" type="button" aria-label="停止" title="停止（2回で先頭へ）">${icon('stop')}</button>
      <button class="tbtn tbtn--rec" data-act="rec" type="button" aria-label="録音" title="録音（R）">${icon('record')}</button>
      <span class="tb-sep" aria-hidden="true"></span>
      <button class="tbtn tbtn--tog" data-act="loop" type="button" aria-pressed="false" aria-label="ループ" title="ループ（L）">${icon('loop')}</button>
      <button class="tbtn tbtn--tog" data-act="metro" type="button" aria-pressed="false" aria-label="メトロノーム" title="メトロノーム（C）">${icon('metronome')}</button>
      <button class="tbtn tbtn--tog tbtn--txt" data-act="countin" type="button" aria-pressed="false" title="録音前に1小節カウント">COUNT</button>
    </div>
    <div class="lcd" role="group" aria-label="位置とテンポ">
      <div class="lcd-main" aria-live="off"><span class="lcd-pos">001.1.000</span><span class="lcd-time">00:00.000</span></div>
      <div class="lcd-cells">
        <button class="lcd-cell" data-lcd="bpm" type="button" title="ドラッグで変更・クリックで入力"><small>BPM</small><b class="lcd-bpm">120</b></button>
        <button class="lcd-cell" data-lcd="sig" type="button"><small>拍子</small><b class="lcd-sig">4/4</b></button>
        <button class="lcd-cell" data-lcd="key" type="button"><small>KEY</small><b class="lcd-key">C</b></button>
      </div>
    </div>
    <div class="tb-vu" aria-hidden="true"><canvas class="vu" id="vuL"></canvas><canvas class="vu" id="vuR"></canvas></div>
    <div class="tb-tools">
      <button class="tbtn" data-act="undo" type="button" aria-label="元に戻す" title="元に戻す（Ctrl+Z）">${icon('undo')}</button>
      <button class="tbtn" data-act="redo" type="button" aria-label="やり直す" title="やり直す（Ctrl+Shift+Z）">${icon('redo')}</button>
      <button class="tbtn tbtn--gold" data-act="export" type="button" title="WAV に書き出す">${icon('download')}<span>書き出し</span></button>
    </div>
  </div>
  <div class="tb-cheek tb-cheek--r" aria-hidden="true"></div>`;
  els = {
    root, song: $('.tb-song', root), medal: $('.tb-medal', root), name: $('.tb-song-name', root), meta: $('.tb-song-meta', root),
    pos: $('.lcd-pos', root), time: $('.lcd-time', root), bpm: $('.lcd-bpm', root), sig: $('.lcd-sig', root), key: $('.lcd-key', root),
    play: $('[data-act=play]', root), rec: $('[data-act=rec]', root), loop: $('[data-act=loop]', root), metro: $('[data-act=metro]', root), countin: $('[data-act=countin]', root),
  };
  vuL = new VU($('#vuL', root), 'L');
  vuR = new VU($('#vuR', root), 'R');

  els.song.addEventListener('click', () => go('library'));
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'play') engine.toggle();
    else if (act === 'stop') engine.stop();
    else if (act === 'rewind') engine.setPos(state.project.loop.on && engine.beatNow() > state.project.loop.start + 0.1 ? state.project.loop.start : 0);
    else if (act === 'rec') engine.record();
    else if (act === 'loop') toggleLoop();
    else if (act === 'metro') { settings.set('metro', !settings.get('metro')); refresh(); }
    else if (act === 'countin') { settings.set('countIn', !settings.get('countIn')); refresh(); }
    else if (act === 'undo') undo();
    else if (act === 'redo') redo();
    else if (act === 'export') openExport();
  });

  // BPM：上下ドラッグで変更、クリックで入力
  const bpmCell = $('[data-lcd=bpm]', root);
  let sy = 0, sb = 0, moved = false;
  bpmCell.addEventListener('pointerdown', (e) => {
    sy = e.clientY; sb = state.project.bpm; moved = false;
    bpmCell.setPointerCapture(e.pointerId);
  });
  bpmCell.addEventListener('pointermove', (e) => {
    if (!bpmCell.hasPointerCapture(e.pointerId)) return;
    const d = Math.round((sy - e.clientY) / (e.shiftKey ? 12 : 3));
    if (!moved && Math.abs(sy - e.clientY) > 3) { moved = true; begin(); }
    if (moved) { state.project.bpm = clamp(sb + d, 30, 300); engine.reanchor(); refresh(); bus.emit('project-soft'); }
  });
  bpmCell.addEventListener('pointerup', () => { if (moved) end(true); else bpmPopover(bpmCell); });
  $('[data-lcd=sig]', root).addEventListener('click', (e) => sigMenu(e.currentTarget));
  $('[data-lcd=key]', root).addEventListener('click', (e) => keyPopover(e.currentTarget));

  bus.on('project', refresh);
  bus.on('project-soft', refresh);
  bus.on('project-open', refresh);
  bus.on('transport', refresh);
  refresh();
  return { frame };
}

export function toggleLoop() {
  edit((p) => {
    p.loop.on = !p.loop.on;
    if (p.loop.on && p.loop.end <= p.loop.start) { p.loop.start = 0; p.loop.end = barBeats(p) * 4; }
  });
  engine.reanchor();
}

function bpmPopover(anchor) {
  const p = state.project;
  const input = h('input', { class: 'field field--num', type: 'number', min: '30', max: '300', step: '0.1', value: String(p.bpm), 'aria-label': 'BPM' });
  const apply = () => { const v = clamp(parseFloat(input.value) || p.bpm, 30, 300); edit((pp) => { pp.bpm = Math.round(v * 10) / 10; }); engine.reanchor(); };
  const taps = [];
  const tap = h('button', { class: 'btn btn--tap', type: 'button', html: icon('tap') + '<span>タップ</span>' });
  tap.addEventListener('pointerdown', () => {
    const t = performance.now();
    if (taps.length && t - taps[taps.length - 1] > 2000) taps.length = 0;
    taps.push(t);
    if (taps.length > 8) taps.shift();
    if (taps.length >= 2) {
      const iv = (taps[taps.length - 1] - taps[0]) / (taps.length - 1);
      input.value = String(Math.round(60000 / iv * 10) / 10);
      apply();
    }
  });
  input.addEventListener('change', apply);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { apply(); } });
  popover(anchor, h('div', { class: 'pop-bpm' }, h('label', { class: 'pop-label' }, 'テンポ（BPM）'), h('div', { class: 'row gap8' }, input, tap), h('p', { class: 'hint' }, 'BPM の上で上下にドラッグしても変えられます。')));
}

function sigMenu(anchor) {
  const sigs = [[4, 4], [3, 4], [6, 8], [2, 4], [5, 4], [7, 8], [12, 8]];
  menu(anchor, sigs.map((s) => ({ label: s.join('/'), active: state.project.sig.join('/') === s.join('/'), onClick: () => edit((p) => { p.sig = s; }) })));
}

function keyPopover(anchor) {
  const p = state.project;
  const grid = h('div', { class: 'keygrid' }, KEY_NAMES.map((k, i) => h('button', { class: 'keybtn' + (p.key === i ? ' is-on' : ''), type: 'button', onclick: () => { edit((pp) => { pp.key = i; }); closeAndRe(); } }, k)));
  const modes = h('div', { class: 'seg' }, [['major', 'メジャー'], ['minor', 'マイナー']].map(([m, l]) => h('button', { class: 'seg-b' + (p.mode === m ? ' is-on' : ''), type: 'button', onclick: () => { edit((pp) => { pp.mode = m; }); closeAndRe(); } }, l)));
  let pop;
  const closeAndRe = () => { pop.close(); };
  pop = popover(anchor, h('div', { class: 'pop-key' }, h('label', { class: 'pop-label' }, '曲のキー（コードパッドの基準）'), grid, modes));
}

async function openExport() {
  const p = state.project;
  const endB = projectEndBeat(p);
  if (endB <= 0) { toast('まだ書き出す音がありません', 'info'); return; }
  let range = 'all', bits = 24, norm = true;
  const seg = (opts, val, set) => h('div', { class: 'seg' }, opts.map(([v, l]) => {
    const b = h('button', { class: 'seg-b' + (v === val ? ' is-on' : ''), type: 'button' }, l);
    b.addEventListener('click', () => { b.parentNode.querySelectorAll('.seg-b').forEach((x) => x.classList.remove('is-on')); b.classList.add('is-on'); set(v); });
    return b;
  }));
  const status = h('p', { class: 'hint' }, `長さ ${fmtTime(endB * 60 / p.bpm)}（${Math.ceil(endB / barBeats(p))} 小節）`);
  const body = h('div', { class: 'export' },
    h('div', { class: 'form-row' }, h('span', { class: 'form-label' }, '範囲'), seg([['all', '曲全体'], ['loop', 'ループ範囲']], range, (v) => (range = v))),
    h('div', { class: 'form-row' }, h('span', { class: 'form-label' }, '品質'), seg([[24, '24bit（制作用）'], [16, '16bit（CD）']], bits, (v) => (bits = v))),
    h('div', { class: 'form-row' }, h('span', { class: 'form-label' }, '音量'), seg([[true, 'ノーマライズ'], [false, 'そのまま']], norm, (v) => (norm = v))),
    status);
  modal({
    title: 'WAV に書き出す', body,
    actions: [{ label: 'やめる' }, {
      label: '書き出す', primary: true, onClick: () => {
        status.textContent = '描画しています…（アンプやエフェクトも全部かけています）';
        exportProject(p, { range, bits, normalize: norm }).then((blob) => {
          downloadBlob(blob, `${p.name.replace(/[\\/:*?"<>|]/g, '_')}.wav`);
          toast('書き出しました', 'ok');
          document.querySelector('dialog.modal[open]')?.close();
        }).catch((e) => { status.textContent = '失敗しました：' + e.message; });
        return false;
      },
    }],
  });
}

function refresh() {
  const p = state.project;
  if (!p) return;
  els.medal.replaceChildren(medallion(p.icon, 34));
  els.name.textContent = p.name;
  els.meta.textContent = `${p.tracks.length} トラック`;
  els.bpm.textContent = (Math.round(p.bpm * 10) / 10).toString();
  els.sig.textContent = p.sig.join('/');
  els.key.textContent = KEY_NAMES[p.key] + (p.mode === 'minor' ? 'm' : '');
  const T = engine.T;
  els.play.classList.toggle('is-on', T.playing);
  els.play.innerHTML = icon(T.playing ? 'pause' : 'play');
  els.play.setAttribute('aria-label', T.playing ? '一時停止' : '再生');
  els.rec.classList.toggle('is-on', T.recording);
  setPressed(els.loop, p.loop.on);
  setPressed(els.metro, settings.get('metro'));
  setPressed(els.countin, settings.get('countIn'));
  document.body.classList.toggle('is-recording', T.recording);
}
const setPressed = (b, v) => { b.classList.toggle('is-on', !!v); b.setAttribute('aria-pressed', String(!!v)); };

let lastPos = '';
function frame() {
  const p = state.project;
  if (!p || !engine.ctx) return;
  const b = engine.beatNow();
  const bb = barBeats(p);
  let s;
  if (engine.isCountIn()) s = 'COUNT ' + (Math.floor(b - engine.T.segs[0].beat0 + bb) + 1);
  else {
    const bar = Math.floor(b / bb) + 1, beat = Math.floor(b % bb) + 1, tick = Math.floor((b % 1) * 960);
    s = String(Math.max(1, bar)).padStart(3, '0') + '.' + beat + '.' + String(tick).padStart(3, '0');
  }
  if (s !== lastPos) { els.pos.textContent = s; els.time.textContent = fmtTime(Math.max(0, b) * 60 / p.bpm); lastPos = s; }
  const [[pl, rl], [pr, rr]] = engine.masterPeaks();
  vuL.draw(rl, pl);
  vuR.draw(rr, pr);
}
