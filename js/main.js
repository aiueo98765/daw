// 起動：質感 → 音声エンジン → 曲 → 画面。画面切り替え・ショートカット・PC キーボード演奏
import { $, $$, h, bus, settings, toast, isTyping } from './util.js';
import { initTextures } from './ui/textures.js';
import { icon, medallion } from './ui/icons.js';
import { engine } from './audio/engine.js';
import { instBank } from './audio/instruments.js';
import { state, openProject, setProject, demoProject, undo, redo, saveNow, curTrack, listProjects } from './project.js';
import { mountTopbar } from './views/topbar.js';
import { mountLibrary } from './views/library.js';
import { mountStudio, studioApi } from './views/studio.js';
import { mountRig } from './views/rig.js';
import { mountChords } from './views/chords.js';
import { mountGrand, grandApi } from './views/grand.js';
import { midiApi } from './midi.js';
import { inputError } from './audio/io.js';

const VIEWS = [
  ['library', 'ライブラリ', 'library'],
  ['studio', 'スタジオ', 'studio'],
  ['rig', 'アンプ', 'amp'],
  ['chords', 'コード', 'chords'],
  ['grand', 'グランド', 'grand'],
];
const views = {};
let current = null, topbar = null;

async function boot() {
  const splash = $('#splash');
  const bar = $('.splash-bar i', splash);
  const msg = $('.splash-msg', splash);
  const step = (t, p) => { msg.textContent = t; bar.style.transform = `scaleX(${p})`; };
  try {
    step('木と金属を削り出しています', 0.12);
    await initTextures();
    step('真空管を温めています', 0.32);
    await engine.init();
    step('曲を開いています', 0.5);
    const last = settings.get('lastProject');
    let ok = last && (await openProject(last).catch(() => false));
    if (!ok) {
      const list = await listProjects();
      if (list.length) ok = await openProject(list[0].id);
    }
    if (!ok) await setProject(demoProject());
    step('ピアノの弦を張っています', 0.62);
    mountAll();
    // 音源は裏で作る（ピアノから先に）
    let warmed = false;
    const pill = $('#warm');
    instBank.prewarm((d, n) => {
      if (!warmed) step(`ピアノの弦を張っています ${d}/${n}`, 0.62 + (d / n) * 0.38);
      pill.hidden = false;
      pill.querySelector('span').textContent = `生音を読み込んでいます ${d}/${n}`;
      if (d === n) setTimeout(() => (pill.hidden = true), 600);
    });
    await new Promise((r) => setTimeout(r, 650));
    warmed = true;
    splash.classList.add('is-out');
    setTimeout(() => splash.remove(), 900);
    midiApi.auto();
  } catch (e) {
    console.error(e);
    msg.textContent = '起動できませんでした：' + (e.message || e);
    splash.classList.add('is-error');
  }
}

function mountAll() {
  topbar = mountTopbar($('#topbar'), { go });
  const rail = $('#rail');
  rail.replaceChildren(
    h('div', { class: 'rail-plate' },
      ...VIEWS.map(([id, label, ic]) => h('a', { class: 'rail-btn', href: '#' + id, 'data-view': id, 'aria-label': label },
        h('span', { class: 'rail-ico', html: icon(ic) }), h('span', { class: 'rail-label' }, label)))),
    h('div', { class: 'rail-foot', 'aria-hidden': 'true' }, h('i', { class: 'rail-screw' }), h('i', { class: 'rail-screw' })));
  views.library = mountLibrary($('#view-library'), { go });
  views.studio = mountStudio($('#view-studio'), { go });
  views.rig = mountRig($('#view-rig'), { go });
  views.chords = mountChords($('#view-chords'), { go });
  views.grand = mountGrand($('#view-grand'), { go });
  window.addEventListener('hashchange', () => activate(fromHash()));
  activate(fromHash() || 'studio');
  requestAnimationFrame(loop);
}

const fromHash = () => { const v = location.hash.slice(1); return views[v] ? v : null; };
export function go(v) {
  if (location.hash.slice(1) !== v) location.hash = v;
  else activate(v);
}
function activate(v) {
  if (!v || !views[v]) v = 'studio';
  if (current === v) return;
  const prev = current;
  current = v;
  if (prev && views[prev].hide) views[prev].hide();
  for (const [id] of VIEWS) {
    const sec = $('#view-' + id);
    const on = id === v;
    sec.hidden = !on;
    sec.classList.toggle('is-active', on);
  }
  $$('.rail-btn').forEach((a) => {
    const on = a.dataset.view === v;
    a.classList.toggle('is-on', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  document.body.dataset.view = v;
  views[v].show && views[v].show();
  const label = VIEWS.find((x) => x[0] === v)[1];
  document.title = `${label} — ${state.project ? state.project.name + ' · ' : ''}AURUM STUDIO`;
}

function loop(now) {
  requestAnimationFrame(loop);
  if (document.hidden) return;
  engine.pollVis((e) => bus.emit('vis', e));
  topbar && topbar.frame(now);
  const v = views[current];
  v && v.frame && v.frame(now);
}

// ── PC キーボードで弾く（A W S E D F T G Y H U J K O L P ;） ──
const TYPE_MAP = { KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6, KeyG: 7, KeyY: 8, KeyH: 9, KeyU: 10, KeyJ: 11, KeyK: 12, KeyO: 13, KeyL: 14, KeyP: 15, Semicolon: 16 };
let octave = 60;
const typed = new Map();
const typingOn = () => current === 'grand' || (settings.get('typing') && current !== 'chords' && current !== 'library');
const typeInst = () => { if (current === 'grand') return 'piano'; const t = curTrack(); return t && t.kind === 'inst' ? t.inst : 'piano'; };

function onKeyDown(e) {
  if (e.defaultPrevented || isTyping() || !state.project) return;
  if (document.querySelector('dialog[open]')) return;
  const mod = e.ctrlKey || e.metaKey;
  // 演奏
  if (!mod && !e.altKey && typingOn()) {
    if (e.code in TYPE_MAP) {
      e.preventDefault();
      if (e.repeat || typed.has(e.code)) return;
      const m = octave + TYPE_MAP[e.code];
      const type = typeInst();
      typed.set(e.code, [type, m]);
      engine.noteOn(type, m, e.shiftKey && current !== 'grand' ? 1 : 0.8);
      return;
    }
    if (e.code === 'KeyZ' || e.code === 'KeyX') {
      e.preventDefault();
      octave = Math.max(24, Math.min(96, octave + (e.code === 'KeyZ' ? -12 : 12)));
      toast(`オクターブ C${octave / 12 - 1}`, 'info', 900);
      return;
    }
    if (current === 'grand' && (e.key === 'Shift') && !e.repeat) { grandApi.pedal(true); return; }
  }
  const k = e.key;
  if (k === ' ' && !mod) {
    const a = document.activeElement;
    if (a && a.matches('button, a, [role=slider], [role=switch], [role=radio], summary') && a.matches(':focus-visible')) return;
    e.preventDefault();
    if (!e.repeat) engine.toggle();
    return;
  }
  if (mod && !e.shiftKey && e.code === 'KeyZ') { e.preventDefault(); undo(); return; }
  if (mod && ((e.shiftKey && e.code === 'KeyZ') || e.code === 'KeyY')) { e.preventDefault(); redo(); return; }
  if (mod && e.code === 'KeyS') { e.preventDefault(); saveNow(); toast('保存しました', 'ok', 1200); return; }
  if (e.repeat) return;
  const click = (sel) => { const b = $(sel); b && b.click(); };
  if (!mod && !e.altKey) {
    if (e.code === 'KeyR') { e.preventDefault(); click('[data-act=rec]'); return; }
    if (e.code === 'KeyL') { e.preventDefault(); click('[data-act=loop]'); return; }
    if (e.code === 'KeyC') { e.preventDefault(); click('[data-act=metro]'); return; }
    if (k === 'Home' || k === 'Enter' && current === 'studio' && document.activeElement === document.body) { e.preventDefault(); click('[data-act=rewind]'); return; }
  }
  if (current !== 'studio') return;
  if (!mod && e.code === 'KeyS') { e.preventDefault(); studioApi.splitAtPlayhead && studioApi.splitAtPlayhead(); return; }
  if (!mod && (k === 'Delete' || k === 'Backspace')) { e.preventDefault(); studioApi.deleteSel && studioApi.deleteSel(); return; }
  if (mod && e.code === 'KeyD') { e.preventDefault(); studioApi.duplicateSel && studioApi.duplicateSel(); return; }
  if (mod && e.code === 'KeyC') { e.preventDefault(); studioApi.copySel && studioApi.copySel(); return; }
  if (mod && e.code === 'KeyV') { e.preventDefault(); studioApi.paste && studioApi.paste(); return; }
  if (mod && e.code === 'KeyA') { e.preventDefault(); studioApi.selectAll && studioApi.selectAll(); }
}
function onKeyUp(e) {
  if (typed.has(e.code)) {
    const [type, m] = typed.get(e.code);
    typed.delete(e.code);
    engine.noteOff(type, m);
  }
  if (e.key === 'Shift' && current === 'grand') grandApi.pedal(false);
}
document.addEventListener('keydown', onKeyDown);
document.addEventListener('keyup', onKeyUp);
window.addEventListener('blur', () => {
  for (const [type, m] of typed.values()) engine.noteOff(type, m);
  typed.clear();
});

// ── 合図 ──
bus.on('need-arm', () => toast('録音するトラックの「●」を押して、録音待機にしてください', 'info', 3600));
bus.on('io-error', (e) => toast(inputError(e), 'error', 6000));
bus.on('project-open', () => { if (current) document.title = `${VIEWS.find((x) => x[0] === current)[1]} — ${state.project.name} · AURUM STUDIO`; });

// 最初の操作で音を起こす（ブラウザの自動再生制限）
const wake = () => { if (engine.ctx && engine.ctx.state !== 'running') engine.ctx.resume(); };
document.addEventListener('pointerdown', wake, true);
document.addEventListener('keydown', wake, true);
window.addEventListener('beforeunload', () => saveNow());
document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });

boot();
