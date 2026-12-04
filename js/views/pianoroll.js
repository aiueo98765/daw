// ピアノロール：MIDI クリップの音符を描く・動かす・伸ばす・消す・強さを変える
import { h, $, bus, clamp, midiName, pc } from '../util.js';
import { icon } from '../ui/icons.js';
import { engine } from '../audio/engine.js';
import { state, begin, end, edit, findClip, barBeats } from '../project.js';
import { scalePcs } from '../theory.js';
import { snapVal } from './studio.js';

const KEYS_W = 52, VEL_H = 46, LO = 21, HI = 108;
const isBlack = (m) => [1, 3, 6, 8, 10].includes(pc(m));

export function mountRoll(el, { onTitle }) {
  el.innerHTML = `
  <div class="roll">
    <div class="roll-bar">
      <span class="roll-name"></span>
      <div class="tg">
        <button class="btn btn--sm" type="button" data-r="quant" title="選んだ音符（なければ全部）をグリッドに合わせる">${icon('magnet')}<span>クオンタイズ</span></button>
        <button class="btn btn--sm" type="button" data-r="selall">すべて選択</button>
        <button class="ibtn" type="button" data-r="zout" aria-label="縮小">${icon('zoomOut')}</button>
        <button class="ibtn" type="button" data-r="zin" aria-label="拡大">${icon('zoomIn')}</button>
      </div>
      <p class="roll-tip">空きをクリックで音符を置く・ドラッグで長さ／端で伸縮・右クリックで消す・下段で強さ</p>
    </div>
    <div class="roll-main" tabindex="0" aria-label="ピアノロール"><canvas></canvas></div>
    <div class="roll-empty"><span>${icon('piano')}</span><p>スタジオの MIDI クリップをダブルクリックすると、ここで音符を編集できます。<br>楽器トラックの空いた所をダブルクリックすると新しいクリップができます。</p></div>
  </div>`;
  const main = $('.roll-main', el), cv = $('canvas', el), g = cv.getContext('2d');
  const R = { id: null, ppb: 64, rowH: 13, sx: 0, sy: 0, w: 0, h: 0, dpr: 1, sel: new Set(), lastLen: 1, dirty: true };
  const rootRoll = $('.roll', el);

  const cur = () => (R.id ? findClip(R.id) : null);

  function open(id) {
    const f = findClip(id);
    if (!f || f.t.kind !== 'inst') return;
    R.id = id;
    R.sel.clear();
    R.sx = 0;
    const ps = f.c.notes.map((n) => n.p);
    const center = ps.length ? (Math.min(...ps) + Math.max(...ps)) / 2 : 60;
    resize();
    R.sy = clamp((HI - center) * R.rowH - (R.h - VEL_H) / 2, 0, Math.max(0, (HI - LO + 1) * R.rowH - (R.h - VEL_H)));
    refresh();
  }
  function close() { R.id = null; refresh(); }
  function closeIfGone() { if (R.id && !findClip(R.id)) close(); }
  function refresh() {
    const f = cur();
    rootRoll.classList.toggle('is-empty', !f);
    $('.roll-name', el).textContent = f ? `${f.t.name} ／ ${f.c.name || 'MIDI'}` : '';
    onTitle && onTitle(f ? f.c.name || 'MIDI' : '');
    resize();
    R.dirty = true;
  }

  function resize() {
    const r = main.getBoundingClientRect();
    const dpr = Math.min(2, devicePixelRatio || 1);
    R.w = Math.max(1, Math.floor(r.width)); R.h = Math.max(1, Math.floor(r.height)); R.dpr = dpr;
    cv.width = Math.round(R.w * dpr); cv.height = Math.round(R.h * dpr);
    cv.style.width = R.w + 'px'; cv.style.height = R.h + 'px';
    R.dirty = true;
  }
  new ResizeObserver(resize).observe(main);

  const gridH = () => R.h - VEL_H;
  const xOf = (t) => KEYS_W + (t - R.sx) * R.ppb;
  const tOf = (x) => R.sx + (x - KEYS_W) / R.ppb;
  const yOf = (p) => (HI - p) * R.rowH - R.sy;
  const pOf = (y) => HI - Math.floor((y + R.sy) / R.rowH);
  const sn = (t, free) => { const s = snapVal(); return !s || free ? t : Math.round(t / s) * s; };
  const snFloor = (t, free) => { const s = snapVal(); return !s || free ? t : Math.floor(t / s) * s; };

  function draw() {
    const f = cur();
    g.setTransform(R.dpr, 0, 0, R.dpr, 0, 0);
    g.fillStyle = '#0b0d11';
    g.fillRect(0, 0, R.w, R.h);
    if (!f) return;
    const { t: tr, c } = f;
    const p = state.project;
    const scale = scalePcs(p.key, p.mode);
    const GH = gridH();
    g.save();
    g.beginPath(); g.rect(0, 0, R.w, GH); g.clip();
    for (let m = HI; m >= LO; m--) {
      const y = yOf(m);
      if (y > GH || y + R.rowH < 0) continue;
      g.fillStyle = isBlack(m) ? '#0a0b0e' : scale.has(pc(m)) ? '#12151b' : '#0f1116';
      g.fillRect(KEYS_W, y, R.w - KEYS_W, R.rowH);
      g.fillStyle = pc(m) === 0 ? 'rgba(255,255,255,.07)' : 'rgba(255,255,255,.025)';
      g.fillRect(KEYS_W, y + R.rowH - 1, R.w - KEYS_W, 1);
    }
    // 縦線
    const bb = barBeats(p);
    const s = snapVal() || 0.25;
    const step = R.ppb * s < 8 ? 1 : s;
    for (let t = Math.floor(R.sx / step) * step; xOf(t) < R.w; t += step) {
      const x = Math.round(xOf(t)) + 0.5;
      if (x < KEYS_W) continue;
      const bar = Math.abs(t / bb - Math.round(t / bb)) < 1e-6, beat = Math.abs(t - Math.round(t)) < 1e-6;
      g.fillStyle = bar ? 'rgba(255,255,255,.12)' : beat ? 'rgba(255,255,255,.05)' : 'rgba(255,255,255,.022)';
      g.fillRect(x - 0.5, 0, 1, GH);
    }
    // クリップの外側
    const xe = xOf(c.len);
    g.fillStyle = 'rgba(0,0,0,.45)';
    if (xe < R.w) g.fillRect(Math.max(KEYS_W, xe), 0, R.w - Math.max(KEYS_W, xe), GH);
    // 音符
    for (let i = 0; i < c.notes.length; i++) {
      const n = c.notes[i];
      const x = xOf(n.t), w = Math.max(3, n.d * R.ppb - 1), y = yOf(n.p);
      if (x > R.w || x + w < KEYS_W || y > GH || y + R.rowH < 0) continue;
      const sel = R.sel.has(i);
      const out = n.t < 0 || n.t >= c.len;
      g.globalAlpha = out ? 0.3 : 0.45 + n.v * 0.55;
      g.fillStyle = sel ? '#f3dca6' : tr.color;
      g.beginPath();
      g.roundRect ? g.roundRect(x, y + 1, w, R.rowH - 2, 3) : g.rect(x, y + 1, w, R.rowH - 2);
      g.fill();
      g.globalAlpha = 1;
      g.strokeStyle = sel ? '#fff6dc' : 'rgba(0,0,0,.45)';
      g.lineWidth = 1;
      g.stroke();
      if (w > 30 && R.rowH >= 11) { g.fillStyle = 'rgba(10,10,12,.75)'; g.font = '600 9px Montserrat, sans-serif'; g.textBaseline = 'middle'; g.fillText(midiName(n.p), x + 4, y + R.rowH / 2 + 0.5); }
    }
    // 再生ヘッド
    const T = engine.T;
    if (T.playing) {
      const b = engine.beatNow() - c.start;
      if (b >= 0 && b <= c.len) { g.fillStyle = '#f3dca6'; g.fillRect(xOf(b), 0, 1.2, GH); }
    }
    g.restore();
    // 鍵盤
    for (let m = HI; m >= LO; m--) {
      const y = yOf(m);
      if (y > GH || y + R.rowH < 0) continue;
      const bk = isBlack(m);
      g.fillStyle = bk ? '#16171b' : '#e9e2d2';
      g.fillRect(0, y, bk ? KEYS_W * 0.62 : KEYS_W, R.rowH - (bk ? 0 : 1));
      if (bk) { g.fillStyle = '#d8d0bf'; g.fillRect(KEYS_W * 0.62, y, KEYS_W * 0.38, R.rowH - 1); }
      if (pc(m) === 0) { g.fillStyle = '#5c4a2c'; g.font = '700 9px Montserrat, sans-serif'; g.textBaseline = 'middle'; g.fillText(midiName(m), KEYS_W - 24, y + R.rowH / 2); }
    }
    g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(KEYS_W - 1, 0, 1, GH);
    // 強さレーン
    g.fillStyle = '#101216';
    g.fillRect(0, GH, R.w, VEL_H);
    g.fillStyle = 'rgba(255,255,255,.07)';
    g.fillRect(0, GH, R.w, 1);
    g.fillStyle = 'rgba(236,230,218,.45)';
    g.font = '600 9px Montserrat, sans-serif';
    g.fillText('強さ', 10, GH + VEL_H / 2);
    for (let i = 0; i < c.notes.length; i++) {
      const n = c.notes[i];
      const x = xOf(n.t);
      if (x < KEYS_W || x > R.w) continue;
      const hh = (VEL_H - 10) * n.v;
      g.fillStyle = R.sel.has(i) ? '#f3dca6' : tr.color;
      g.fillRect(x, GH + VEL_H - 4 - hh, 3, hh);
      g.beginPath(); g.arc(x + 1.5, GH + VEL_H - 4 - hh, 2.6, 0, Math.PI * 2); g.fill();
    }
  }

  function hitNote(x, y) {
    const f = cur();
    if (!f) return null;
    const ns = f.c.notes;
    for (let i = ns.length - 1; i >= 0; i--) {
      const n = ns[i];
      const nx = xOf(n.t), nw = Math.max(3, n.d * R.ppb), ny = yOf(n.p);
      if (x >= nx && x <= nx + nw && y >= ny && y < ny + R.rowH) return { i, edge: nx + nw - x < Math.min(8, nw / 3) };
    }
    return null;
  }
  const audition = (m, v = 0.8) => { const f = cur(); if (f) engine.trigger(f.t.inst, m, v, engine.ctx.currentTime, 0.35); };

  function local(e) { const r = main.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }

  main.addEventListener('pointerdown', (e) => {
    const f = cur();
    if (!f) return;
    main.focus({ preventScroll: true });
    const { x, y } = local(e);
    const c = f.c;
    if (y >= gridH()) return velDrag(e, x, y);
    if (x < KEYS_W) { audition(pOf(y)); return; }
    const hit = hitNote(x, y);
    if (e.button === 2 || (hit && e.altKey)) { if (hit) { edit(() => { cur().c.notes.splice(hit.i, 1); }, false); R.sel.clear(); R.dirty = true; } return; }
    begin();
    let mode, idxs, orig, anchorIdx = -1;
    const x0 = e.clientX, y0 = e.clientY;
    if (hit) {
      if (!R.sel.has(hit.i)) { if (!e.shiftKey) R.sel.clear(); R.sel.add(hit.i); }
      mode = hit.edge ? 'len' : 'move';
      anchorIdx = hit.i;
      audition(c.notes[hit.i].p, c.notes[hit.i].v);
    } else {
      // 新しい音符
      const t = Math.max(0, snFloor(tOf(x), e.shiftKey));
      const p = clamp(pOf(y), LO, HI);
      c.notes.push({ p, t: +t.toFixed(4), d: R.lastLen, v: 0.8 });
      R.sel.clear(); R.sel.add(c.notes.length - 1);
      mode = 'new';
      audition(p);
    }
    idxs = [...R.sel];
    orig = idxs.map((i) => ({ ...c.notes[i] }));
    let moved = false;
    R.dirty = true;
    main.setPointerCapture(e.pointerId);
    const mv = (ev) => {
      const dx = (ev.clientX - x0) / R.ppb, dy = ev.clientY - y0;
      if (!moved && Math.abs(ev.clientX - x0) < 3 && Math.abs(dy) < 3) return;
      moved = true;
      const free = ev.shiftKey;
      const cc = cur().c;
      if (mode === 'move') {
        const dp = -Math.round(dy / R.rowH);
        const a = orig[Math.max(0, idxs.indexOf(anchorIdx))];
        const nt = sn(a.t + dx, free);
        const dt = nt - a.t;
        idxs.forEach((i, k) => { const n = cc.notes[i]; n.t = +Math.max(0, orig[k].t + dt).toFixed(4); n.p = clamp(orig[k].p + dp, LO, HI); });
      } else {
        idxs.forEach((i, k) => {
          const n = cc.notes[i];
          const endT = sn(orig[k].t + orig[k].d + dx, free);
          n.d = +Math.max(0.0625, endT - orig[k].t).toFixed(4);
          if (k === 0) R.lastLen = n.d;
        });
      }
      R.dirty = true;
      bus.emit('roll-edit');
    };
    const up = () => {
      main.removeEventListener('pointermove', mv); main.removeEventListener('pointerup', up); main.removeEventListener('pointercancel', up);
      const cc = cur().c;
      if (mode === 'move' && moved) audition(cc.notes[idxs[0]].p);
      // 並べ直し（選択を保つ）
      const selNotes = new Set([...R.sel].map((i) => cc.notes[i]));
      cc.notes.sort((a, b) => a.t - b.t || a.p - b.p);
      R.sel = new Set(cc.notes.map((n, i) => (selNotes.has(n) ? i : -1)).filter((i) => i >= 0));
      if (cc.notes.length && Math.max(...cc.notes.map((n) => n.t + n.d)) > cc.len + 1e-6 && mode !== 'move') {
        const bb = barBeats();
        cc.len = Math.ceil(Math.max(...cc.notes.map((n) => n.t + n.d)) / bb) * bb;
      }
      end(false);
      R.dirty = true;
    };
    main.addEventListener('pointermove', mv);
    main.addEventListener('pointerup', up);
    main.addEventListener('pointercancel', up);
  });
  main.addEventListener('contextmenu', (e) => e.preventDefault());
  main.addEventListener('dblclick', (e) => {
    const { x, y } = local(e);
    const hit = hitNote(x, y);
    if (hit) { edit(() => { cur().c.notes.splice(hit.i, 1); }, false); R.sel.clear(); R.dirty = true; }
  });

  function velDrag(e, x) {
    const f = cur();
    let best = -1, bd = 10;
    f.c.notes.forEach((n, i) => { const d = Math.abs(xOf(n.t) - x); if (d < bd) { bd = d; best = i; } });
    if (best < 0) return;
    const targets = R.sel.has(best) ? [...R.sel] : [best];
    begin();
    main.setPointerCapture(e.pointerId);
    const set = (ev) => {
      const { y } = local(ev);
      const v = clamp(1 - (y - gridH() - 4) / (VEL_H - 10), 0.05, 1);
      const cc = cur().c;
      targets.forEach((i) => { cc.notes[i].v = +v.toFixed(3); });
      R.dirty = true;
    };
    set(e);
    const up = () => { main.removeEventListener('pointermove', set); main.removeEventListener('pointerup', up); end(false); };
    main.addEventListener('pointermove', set);
    main.addEventListener('pointerup', up);
  }

  main.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      const { x } = local(e);
      const t = tOf(x);
      R.ppb = clamp(R.ppb * Math.exp(-e.deltaY * 0.002), 12, 400);
      R.sx = Math.max(0, t - (x - KEYS_W) / R.ppb);
    } else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) R.sx = Math.max(0, R.sx + (e.deltaX || e.deltaY) / R.ppb);
    else R.sy = clamp(R.sy + e.deltaY, 0, Math.max(0, (HI - LO + 1) * R.rowH - gridH()));
    R.dirty = true;
  }, { passive: false });

  main.addEventListener('keydown', (e) => {
    const f = cur();
    if (!f) return;
    if ((e.key === 'Delete' || e.key === 'Backspace') && R.sel.size) {
      e.preventDefault(); e.stopPropagation();
      const del = new Set(R.sel);
      edit(() => { const cc = cur().c; cc.notes = cc.notes.filter((_, i) => !del.has(i)); }, false);
      R.sel.clear(); R.dirty = true;
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
      e.preventDefault(); e.stopPropagation();
      R.sel = new Set(f.c.notes.map((_, i) => i)); R.dirty = true;
    } else if (['ArrowUp', 'ArrowDown'].includes(e.key) && R.sel.size) {
      e.preventDefault(); e.stopPropagation();
      const d = (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 12 : 1);
      edit(() => { const cc = cur().c; R.sel.forEach((i) => { cc.notes[i].p = clamp(cc.notes[i].p + d, LO, HI); }); }, false);
      R.dirty = true;
    }
  });

  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-r]');
    if (!b) return;
    const f = cur();
    if (!f) return;
    const a = b.dataset.r;
    if (a === 'quant') {
      const s = snapVal() || 0.25;
      const idx = R.sel.size ? [...R.sel] : f.c.notes.map((_, i) => i);
      edit(() => { const cc = cur().c; idx.forEach((i) => { const n = cc.notes[i]; n.t = +(Math.round(n.t / s) * s).toFixed(4); n.d = +Math.max(s / 2, Math.round(n.d / s) * s).toFixed(4); }); }, false);
      R.dirty = true;
    } else if (a === 'selall') { R.sel = new Set(f.c.notes.map((_, i) => i)); R.dirty = true; }
    else if (a === 'zin') { R.ppb = clamp(R.ppb * 1.3, 12, 400); R.dirty = true; }
    else if (a === 'zout') { R.ppb = clamp(R.ppb / 1.3, 12, 400); R.dirty = true; }
  });

  bus.on('project', () => { closeIfGone(); if (R.id) { const f = cur(); if (f) R.sel = new Set([...R.sel].filter((i) => i < f.c.notes.length)); } refresh(); });
  bus.on('project-soft', () => { R.dirty = true; });
  bus.on('project-open', close);

  function frame() {
    if (el.hidden || !R.id) return;
    if (engine.T.playing) R.dirty = true;
    if (R.dirty) { R.dirty = false; draw(); }
  }
  refresh();
  return { open, close, closeIfGone, refresh, frame };
}
