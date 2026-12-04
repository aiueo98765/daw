// 曲データ・元に戻す・保存・トラック/クリップ操作・コードの書き込み
import { uid, bus, settings, debounce, toast, clamp } from './util.js';
import { db } from './store.js';
import { engine, computePeaks } from './audio/engine.js';
import { defaultRig } from './audio/fx.js';
import { INST_INFO } from './audio/instruments.js';
import { pianoVoicing, guitarVoicing, bassNote, PROGRESSIONS, chordName } from './theory.js';
import { GLYPHS } from './ui/icons.js';

export const state = { project: null, sel: new Set(), selTrack: null };
export const TRACK_COLORS = ['#d9b26f', '#6f9be6', '#d0845a', '#58c39a', '#a88be8', '#e0919f', '#57c3cf', '#e8dcc0'];
export const barBeats = (p = state.project) => (p.sig[0] * 4) / p.sig[1];

export function makeTrack(kind, inst, name, idx = 0) {
  return {
    id: uid('trk'), kind, inst: kind === 'inst' ? inst : null,
    name: name || (kind === 'audio' ? 'オーディオ' : INST_INFO[inst].short),
    color: TRACK_COLORS[idx % TRACK_COLORS.length],
    vol: kind === 'inst' && inst === 'bass' ? 0.9 : 0.8, pan: 0, mute: false, solo: false, arm: false,
    send: kind === 'inst' ? (inst === 'piano' ? 0.22 : inst === 'bass' ? 0.02 : 0.12) : 0.08,
    rig: defaultRig(kind, inst), clips: [],
  };
}

const GLYPH_KEYS = Object.keys(GLYPHS);
export function newProject(name = '新しい曲') {
  const g = GLYPH_KEYS[Math.floor(Math.random() * GLYPH_KEYS.length)];
  return {
    id: uid('prj'), v: 1, name,
    icon: { type: 'glyph', glyph: g, mat: ['gold', 'silver', 'rose', 'walnut', 'sapphire'][Math.floor(Math.random() * 5)] },
    bpm: 96, sig: [4, 4], key: 0, mode: 'major',
    loop: { on: false, start: 0, end: 16 }, master: { vol: 1 },
    tracks: [makeTrack('inst', 'piano', 'グランドピアノ', 0), makeTrack('audio', null, 'ギター（入力）', 1), makeTrack('inst', 'bass', 'ベース', 2)],
    createdAt: Date.now(), updatedAt: Date.now(),
  };
}

// ── コード → 音符 ──
// pattern: piano: block|pulse|arp|ballad / guitar: strum|8beat|arp / bass: root|8th|walk
export const PATTERNS = {
  piano: [['ballad', 'バラード'], ['arp', 'アルペジオ'], ['block', '白玉'], ['pulse', '4分刻み']],
  guitar: [['strum', 'ジャーン'], ['8beat', '8ビート'], ['arp', 'アルペジオ']],
  eguitar: [['strum', 'ジャーン'], ['8beat', '8ビート'], ['arp', 'アルペジオ']],
  bass: [['root', '白玉'], ['8th', '8分'], ['walk', 'ウォーク']],
};

export function chordToNotes(inst, ch, len, pattern, bpm, prev = null, vel = 0.78) {
  const spb = 60 / bpm;
  const notes = [];
  const add = (p, t, d, v = vel) => { if (t < len - 1e-6) notes.push({ p, t: +t.toFixed(4), d: +Math.max(0.05, Math.min(d, len - t)).toFixed(4), v: clamp(v, 0.05, 1) }); };
  let voicing = null;
  if (inst === 'piano') {
    const vc = pianoVoicing(ch.root, ch.qual, prev, ch.bass);
    voicing = vc.rh;
    if (pattern === 'block') { vc.all.forEach((m) => add(m, 0, len)); }
    else if (pattern === 'pulse') {
      for (let b = 0; b < len; b += 1) { vc.lh.forEach((m) => add(m, b, 0.9, vel * (b % 2 ? 0.82 : 0.95))); vc.rh.forEach((m) => add(m, b, 0.9, vel * (b % 2 ? 0.78 : 0.9))); }
    } else if (pattern === 'arp') {
      vc.lh.forEach((m) => add(m, 0, len, vel * 0.9));
      const seq = [...vc.rh, vc.rh[0] + 12, ...vc.rh.slice(1).reverse()];
      let i = 0;
      for (let b = 0; b < len; b += 0.5, i++) add(seq[i % seq.length], b, 0.9, vel * (0.7 + (i % 4 === 0 ? 0.2 : 0)));
    } else { // ballad
      add(vc.lh[0], 0, Math.min(len, 2) + 0.5, vel); add(vc.lh[1], 0.5, 1.5, vel * 0.8);
      vc.rh.forEach((m, i) => add(m, 0.02 * i / spb * 0 + 0, len, vel * 0.85));
      if (len > 2) { add(vc.lh[0] + 7 <= vc.rh[0] - 3 ? vc.lh[0] + 7 : vc.lh[1], 2, len - 2, vel * 0.75); vc.rh.forEach((m) => add(m, 2.5, len - 2.5, vel * 0.6)); }
    }
  } else if (inst === 'guitar' || inst === 'eguitar') {
    const gv = guitarVoicing(ch.root, ch.qual, ch.bass);
    voicing = gv.notes;
    const strum = (t, d, down = true, v = vel) => {
      const ns = down ? gv.notes : [...gv.notes].reverse();
      const gap = (0.011 + (1 - v) * 0.01) / spb;
      ns.forEach((m, i) => add(m, t + i * gap, d - i * gap, v * (down ? 1 - i * 0.03 : 0.85 - i * 0.03)));
    };
    if (pattern === '8beat') {
      const pat = [[0, true, 1], [1, true, 0.5], [1.5, false, 0.5], [2.5, false, 0.5], [3, true, 0.5], [3.5, false, 0.5]];
      for (let bar = 0; bar < len; bar += 4) for (const [t, d, l] of pat) if (bar + t < len) strum(bar + t, l + 0.05, d, vel * (d ? 0.95 : 0.75));
    } else if (pattern === 'arp') {
      const ns = gv.notes;
      const order = [0, 2, 1, 3, 2, 4, 3, 5].map((i) => ns[Math.min(i, ns.length - 1)]);
      let i = 0;
      for (let b = 0; b < len; b += 0.5, i++) add(order[i % order.length], b, Math.min(2, len - b), vel * (i % 4 === 0 ? 0.95 : 0.75));
    } else strum(0, len, true);
  } else if (inst === 'bass') {
    const r = bassNote(ch.root, ch.bass);
    voicing = [r];
    if (pattern === '8th') { for (let b = 0; b < len; b += 0.5) add(r, b, 0.45, vel * ((b * 2) % 2 ? 0.75 : 0.95)); }
    else if (pattern === 'walk') {
      const fifth = r + 7, oct = r + 12;
      const seq = [r, fifth, oct, fifth];
      for (let b = 0, i = 0; b < len; b += 1, i++) add(seq[i % 4], b, 0.9, vel * (i % 2 ? 0.8 : 0.95));
    } else add(r, 0, len, vel);
  }
  return { notes, voicing };
}

// ── 保存 ──
async function save() {
  const p = state.project;
  if (!p) return;
  p.updatedAt = Date.now();
  try { await db.put('projects', p); } catch (e) { console.error(e); toast('保存に失敗しました', 'error'); }
}
export const saveSoon = debounce(save, 600);
export const saveNow = () => saveSoon.flush();

// ── 元に戻す ──
let undoStack = [], redoStack = [], pending = null;
const snap = () => JSON.stringify(state.project);

export function changed(hard = true) {
  engine.sync();
  saveSoon();
  bus.emit(hard ? 'project' : 'project-soft');
}
function commitFrom(before, hard = true) {
  if (before === snap()) return;
  undoStack.push(before);
  if (undoStack.length > 150) undoStack.shift();
  redoStack.length = 0;
  changed(hard);
}
export function edit(fn, hard = true) {
  const before = snap();
  fn(state.project);
  commitFrom(before, hard);
}
export function begin() { if (!pending) pending = snap(); }
export function end(hard = false) {
  if (!pending) return;
  const b = pending; pending = null;
  commitFrom(b, hard);
}
function restore(json) {
  const p = JSON.parse(json);
  state.project = p;
  engine.project = p;
  const ids = new Set(p.tracks.flatMap((t) => t.clips.map((c) => c.id)));
  for (const id of [...state.sel]) if (!ids.has(id)) state.sel.delete(id);
  if (!p.tracks.find((t) => t.id === state.selTrack)) state.selTrack = p.tracks[0]?.id || null;
  engine.selTrack = state.selTrack;
  changed(true);
}
export function undo() { if (!undoStack.length) return false; redoStack.push(snap()); restore(undoStack.pop()); return true; }
export function redo() { if (!redoStack.length) return false; undoStack.push(snap()); restore(redoStack.pop()); return true; }
export const canUndo = () => undoStack.length > 0;
export const canRedo = () => redoStack.length > 0;

// ── 開く・一覧 ──
async function loadAudioFor(p) {
  const ids = new Set();
  for (const t of p.tracks) if (t.kind === 'audio') for (const c of t.clips) if (!engine.audio.has(c.audioId)) ids.add(c.audioId);
  await Promise.all([...ids].map(async (id) => {
    const rec = await db.get('audio', id);
    if (!rec) return;
    const buf = new AudioBuffer({ length: rec.ch[0].length, numberOfChannels: rec.ch.length, sampleRate: rec.sr });
    rec.ch.forEach((c, i) => buf.copyToChannel(c, i));
    engine.addAudio(id, buf);
  }));
}

export async function setProject(p) {
  saveNow();
  if (engine.T.playing) engine.stop();
  await loadAudioFor(p);
  state.project = p;
  engine.project = p;
  state.sel.clear();
  state.selTrack = p.tracks[0]?.id || null;
  engine.selTrack = state.selTrack;
  undoStack = []; redoStack = [];
  engine.T.pos = 0;
  engine.sync();
  settings.set('lastProject', p.id);
  await db.put('projects', p);
  bus.emit('project-open');
  bus.emit('project');
}

export async function openProject(id) {
  const p = await db.get('projects', id);
  if (!p) { toast('曲が見つかりませんでした', 'error'); return false; }
  await setProject(p);
  return true;
}

export async function listProjects() {
  const all = await db.all('projects');
  return all.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function deleteProject(id) {
  const all = await db.all('projects');
  const target = all.find((p) => p.id === id);
  if (!target) return;
  const used = new Set();
  for (const p of all) if (p.id !== id) for (const t of p.tracks) for (const c of t.clips) if (c.audioId) used.add(c.audioId);
  for (const t of target.tracks) for (const c of t.clips) if (c.audioId && !used.has(c.audioId)) await db.del('audio', c.audioId);
  await db.del('projects', id);
}

export async function duplicateProject(id) {
  const p = await db.get('projects', id);
  if (!p) return null;
  const q = JSON.parse(JSON.stringify(p));
  q.id = uid('prj');
  q.name = p.name + ' のコピー';
  q.createdAt = q.updatedAt = Date.now();
  await db.put('projects', q);
  return q;
}

export async function patchProject(id, patch) {
  if (state.project && state.project.id === id) { edit((p) => Object.assign(p, patch)); return; }
  const p = await db.get('projects', id);
  if (!p) return;
  Object.assign(p, patch);
  p.updatedAt = Date.now();
  await db.put('projects', p);
}

// ── トラック ──
export const curTrack = () => state.project?.tracks.find((t) => t.id === state.selTrack) || null;
export function selectTrack(id) {
  state.selTrack = id;
  engine.selTrack = id;
  engine.updateMonitor();
  bus.emit('select');
}
export function addTrack(kind, inst) {
  let t;
  edit((p) => {
    t = makeTrack(kind, inst, null, p.tracks.length);
    p.tracks.push(t);
  });
  selectTrack(t.id);
  return t;
}
export function removeTrack(id) {
  edit((p) => { p.tracks = p.tracks.filter((t) => t.id !== id); });
  if (state.selTrack === id) selectTrack(state.project.tracks[0]?.id || null);
}
export function duplicateTrack(id) {
  edit((p) => {
    const i = p.tracks.findIndex((t) => t.id === id);
    if (i < 0) return;
    const c = JSON.parse(JSON.stringify(p.tracks[i]));
    c.id = uid('trk'); c.name += ' 2'; c.arm = false;
    c.clips.forEach((x) => (x.id = uid('clp')));
    c.rig.pedals.forEach((x) => (x.id = uid('fx')));
    p.tracks.splice(i + 1, 0, c);
  });
}
export function findTrackFor(inst, create = true) {
  const p = state.project;
  let t = p.tracks.find((x) => x.kind === 'inst' && x.inst === inst && x.id === state.selTrack)
    || p.tracks.find((x) => x.kind === 'inst' && x.inst === inst && x.arm)
    || p.tracks.find((x) => x.kind === 'inst' && x.inst === inst);
  if (!t && create) { t = makeTrack('inst', inst, null, p.tracks.length); p.tracks.push(t); }
  return t;
}

// ── クリップ ──
export function clipEnd(t, c, p = state.project) { return t.kind === 'audio' ? c.start + c.dur / (60 / p.bpm) : c.start + c.len; }
export function findClip(id) {
  for (const t of state.project.tracks) for (const c of t.clips) if (c.id === id) return { t, c };
  return null;
}

// 指定位置のクリップに音符を書き込む（なければ作る・重なれば伸ばす）
function writeNotes(p, tr, start, len, notes, name) {
  const end = start + len;
  let clip = tr.clips.find((c) => c.start <= start + 1e-6 && c.start + c.len >= start - 1e-6);
  if (clip) {
    clip.notes = clip.notes.filter((n) => !(clip.start + n.t >= start - 1e-6 && clip.start + n.t < end - 1e-6));
    if (clip.start + clip.len < end) clip.len = end - clip.start;
  } else {
    clip = { id: uid('clp'), start, len, notes: [], name };
    const next = tr.clips.filter((c) => c.start >= start).sort((a, b) => a.start - b.start)[0];
    if (next && next.start < end) {
      // 後ろのクリップと合体
      clip.len = Math.max(end, next.start + next.len) - start;
      clip.notes = next.notes.map((n) => ({ ...n, t: n.t + next.start - start }));
      tr.clips = tr.clips.filter((c) => c !== next);
    }
    tr.clips.push(clip);
  }
  for (const n of notes) clip.notes.push({ ...n, t: +(n.t + start - clip.start).toFixed(4) });
  clip.notes.sort((a, b) => a.t - b.t);
  return clip;
}

const lastVoicing = {};
export function writeChord(ch, beat, len, insts, patterns) {
  edit((p) => {
    for (const inst of insts) {
      const tr = findTrackFor(inst);
      const { notes, voicing } = chordToNotes(inst, ch, len, patterns[inst] || PATTERNS[inst][0][0], p.bpm, settings.get('voiceLead') ? lastVoicing[inst] : null, settings.get('chordVel'));
      lastVoicing[inst] = voicing;
      writeNotes(p, tr, beat, len, notes, chordName(ch.root, ch.qual, p.key, p.mode, ch.bass));
    }
  });
}

export function progressionChords(prog, key) {
  return prog.seq.map(([o, q, beats, b]) => ({ root: (key + o) % 12, qual: q, beats, bass: b != null ? (key + b) % 12 : null }));
}

export function writeProgression(prog, key, startBeat, insts, patterns, repeat = 1) {
  edit((p) => {
    const chords = progressionChords(prog, key);
    let beat = startBeat;
    const prev = {};
    for (let r = 0; r < repeat; r++) for (const ch of chords) {
      for (const inst of insts) {
        const tr = findTrackFor(inst);
        const { notes, voicing } = chordToNotes(inst, ch, ch.beats, patterns[inst] || PATTERNS[inst][0][0], p.bpm, prev[inst], settings.get('chordVel'));
        prev[inst] = voicing;
        writeNotes(p, tr, beat, ch.beats, notes, prog.name);
      }
      beat += ch.beats;
    }
    for (const inst of insts) {
      const tr = findTrackFor(inst, false);
      if (tr) tr.clips.filter((c) => c.name === prog.name).forEach((c) => (c.name = prog.name));
    }
  });
}

// ── 録音の取り込み ──
let takeNo = 1;
bus.on('recorded', async (res) => {
  const p = state.project;
  if (!p) return;
  const bb = barBeats(p);
  let audioId = null, buf = null;
  if (res.audio) {
    const { data, sr } = res.audio;
    buf = new AudioBuffer({ length: data[0].length, numberOfChannels: data.length, sampleRate: sr });
    data.forEach((c, i) => buf.copyToChannel(c, i));
    audioId = uid('aud');
    engine.addAudio(audioId, buf);
    try { await db.put('audio', { id: audioId, sr, ch: data }); } catch (e) { toast('録音の保存に失敗しました（容量不足の可能性）', 'error'); }
  }
  edit((pp) => {
    if (res.audio && audioId) {
      const tr = pp.tracks.find((t) => t.id === res.audio.trackId);
      if (tr) {
        const n = tr.clips.length + 1;
        tr.clips.push({ id: uid('clp'), audioId, start: res.audio.startBeat, offset: 0, dur: buf.duration, gain: 1, name: `テイク ${n}` });
      }
    }
    if (res.notesRaw.length && res.instTracks.length) {
      const s = Math.max(0, Math.floor(res.startBeat / bb) * bb);
      const e = Math.max(s + bb, Math.ceil(res.endBeat / bb) * bb);
      const trs = res.instTracks.map((id) => pp.tracks.find((t) => t.id === id)).filter(Boolean);
      const buckets = new Map(trs.map((t) => [t.id, []]));
      for (const n of res.notesRaw) {
        const tr = trs.find((t) => t.inst === n.inst) || trs[0];
        buckets.get(tr.id).push(n);
      }
      for (const tr of trs) {
        const ns = buckets.get(tr.id);
        if (!ns.length) continue;
        tr.clips.push({
          id: uid('clp'), start: s, len: e - s, name: `演奏 ${takeNo++}`,
          notes: ns.map((n) => ({ p: n.p, v: +n.v.toFixed(3), t: +Math.max(0, n.b - s).toFixed(4), d: +Math.max(0.05, n.d).toFixed(4) })).sort((a, b) => a.t - b.t),
        });
      }
    }
  });
  if (res.audio || res.notesRaw.length) toast('録音を取り込みました', 'ok');
});

// ── デモ曲 ──
export function demoProject() {
  const p = newProject('Midnight Glass');
  p.icon = { type: 'glyph', glyph: 'moon', mat: 'sapphire' };
  p.bpm = 84; p.key = 2; p.mode = 'major';
  p.loop = { on: true, start: 0, end: 32 };
  p.tracks = [
    makeTrack('inst', 'piano', 'グランドピアノ', 0),
    makeTrack('inst', 'eguitar', 'エレキ（グラス）', 1),
    makeTrack('inst', 'bass', 'ベース', 2),
    makeTrack('audio', null, 'ギター（入力）', 3),
  ];
  p.tracks[1].vol = 0.55;
  p.tracks[1].pan = 0.25;
  const prog = PROGRESSIONS.find((x) => x.id === 'oudou');
  const chords = progressionChords(prog, p.key);
  const prev = {};
  const mk = (tr, pat, start, reps, name) => {
    const clip = { id: uid('clp'), start, len: 0, notes: [], name };
    let b = 0;
    for (let r = 0; r < reps; r++) for (const ch of chords) {
      const { notes, voicing } = chordToNotes(tr.inst, ch, ch.beats, pat, p.bpm, prev[tr.inst], 0.72);
      prev[tr.inst] = voicing;
      for (const n of notes) clip.notes.push({ ...n, t: +(n.t + b).toFixed(4) });
      b += ch.beats;
    }
    clip.len = b;
    tr.clips.push(clip);
  };
  mk(p.tracks[0], 'ballad', 0, 2, '王道進行');
  mk(p.tracks[1], 'arp', 16, 1, 'グラス・アルペジオ');
  mk(p.tracks[2], 'root', 0, 1, 'ベース');
  mk(p.tracks[2], '8th', 16, 1, 'ベース 8分');
  return p;
}
