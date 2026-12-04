// 音楽理論：コード・ダイアトニック・進行・ボイシング（ピアノ/ギター/ベース）・コード判定
import { pc } from './util.js';

const FLAT = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
const SHARP = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
export const KEY_NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const SHARP_KEYS_MAJ = new Set([7, 2, 9, 4, 11, 6]);
const SHARP_KEYS_MIN = new Set([4, 11, 6, 1, 8]);
export function noteName(p, key = 0, mode = 'major', spell = null) {
  const sharp = spell ? spell === 'sharp' : mode === 'minor' ? SHARP_KEYS_MIN.has(key) : SHARP_KEYS_MAJ.has(key);
  return (sharp ? SHARP : FLAT)[pc(p)];
}

export const QUALS = {
  '': [0, 4, 7], m: [0, 3, 7], dim: [0, 3, 6], aug: [0, 4, 8], sus4: [0, 5, 7], sus2: [0, 2, 7],
  '7': [0, 4, 7, 10], M7: [0, 4, 7, 11], m7: [0, 3, 7, 10], 'm7♭5': [0, 3, 6, 10], dim7: [0, 3, 6, 9], mM7: [0, 3, 7, 11],
  add9: [0, 4, 7, 14], madd9: [0, 3, 7, 14], '9': [0, 4, 7, 10, 14], M9: [0, 4, 7, 11, 14], m9: [0, 3, 7, 10, 14],
  '6': [0, 4, 7, 9], m6: [0, 3, 7, 9], '7sus4': [0, 5, 7, 10], '7♭9': [0, 4, 7, 10, 13],
};
const QUAL_LABEL = { 'm7♭5': 'm7(♭5)', '7♭9': '7(♭9)' };
export const qualLabel = (q) => (q in QUAL_LABEL ? QUAL_LABEL[q] : q);

export function chordName(root, qual, key = 0, mode = 'major', bass = null, spell = null) {
  let s = noteName(root, key, mode, spell) + qualLabel(qual);
  if (bass != null && pc(bass) !== pc(root)) s += '/' + noteName(bass, key, mode, spell);
  return s;
}

const isMinorQ = (q) => q.startsWith('m') && !q.startsWith('M');

// ダイアトニック（三和音・7th・9th）
const MAJOR = [
  { deg: 'I', o: 0, t: '', s: 'M7', n: 'M9' },
  { deg: 'II', o: 2, t: 'm', s: 'm7', n: 'm9', low: true },
  { deg: 'III', o: 4, t: 'm', s: 'm7', n: 'm7', low: true },
  { deg: 'IV', o: 5, t: '', s: 'M7', n: 'M9' },
  { deg: 'V', o: 7, t: '', s: '7', n: '9' },
  { deg: 'VI', o: 9, t: 'm', s: 'm7', n: 'm9', low: true },
  { deg: 'VII', o: 11, t: 'dim', s: 'm7♭5', n: 'm7♭5', low: true },
];
const MINOR = [
  { deg: 'I', o: 0, t: 'm', s: 'm7', n: 'm9', low: true },
  { deg: 'II', o: 2, t: 'dim', s: 'm7♭5', n: 'm7♭5', low: true },
  { deg: '♭III', o: 3, t: '', s: 'M7', n: 'M9' },
  { deg: 'IV', o: 5, t: 'm', s: 'm7', n: 'm9', low: true },
  { deg: 'V', o: 7, t: '', s: '7', n: '7♭9' },
  { deg: '♭VI', o: 8, t: '', s: 'M7', n: 'M9' },
  { deg: '♭VII', o: 10, t: '', s: '7', n: '9' },
];
// スパイス（借用・セカンダリードミナント）
const SPICE_MAJOR = [
  { deg: 'II7', o: 2, t: '7', s: '7', n: '9', tip: 'V/V' },
  { deg: 'III7', o: 4, t: '7', s: '7', n: '7♭9', tip: 'V/vi' },
  { deg: 'VI7', o: 9, t: '7', s: '7', n: '7♭9', tip: 'V/ii' },
  { deg: 'iv', o: 5, t: 'm', s: 'm6', n: 'm7', tip: 'サブドミナントマイナー' },
  { deg: '♭VI', o: 8, t: '', s: 'M7', n: 'M9', tip: '借用' },
  { deg: '♭VII', o: 10, t: '', s: '7', n: '9', tip: '借用' },
  { deg: 'I7', o: 0, t: '7', s: '7', n: '9', tip: 'V/IV' },
];
const SPICE_MINOR = [
  { deg: 'IV', o: 5, t: '', s: '7', n: '9', tip: 'ドリアン' },
  { deg: '♭II', o: 1, t: '', s: 'M7', n: 'M7', tip: 'ナポリ' },
  { deg: 'II7', o: 2, t: '7', s: '7', n: '9', tip: 'V/V' },
  { deg: 'v', o: 7, t: 'm', s: 'm7', n: 'm9', tip: '自然短音階' },
  { deg: 'I', o: 0, t: '', s: 'M7', n: 'M9', tip: 'ピカルディ' },
  { deg: 'VII°', o: 11, t: 'dim', s: 'dim7', n: 'dim7', tip: '導音' },
  { deg: '♭VII', o: 10, t: '', s: 'M7', n: 'add9', tip: '' },
];

const roman = (d, lower) => (lower ? d.replace(/[IV]+/, (m) => m.toLowerCase()) : d);

export function diatonic(key, mode) {
  const src = mode === 'minor' ? MINOR : MAJOR;
  return src.map((c) => ({ ...c, label: roman(c.deg, c.low) + (c.t === 'dim' ? '°' : ''), root: pc(key + c.o) }));
}
export function spice(key, mode) {
  const src = mode === 'minor' ? SPICE_MINOR : SPICE_MAJOR;
  return src.map((c) => ({ ...c, label: c.deg, root: pc(key + c.o) }));
}

export const MODS = [
  { id: 'tri', label: '3和音' },
  { id: '7', label: '7th' },
  { id: '9', label: '9th' },
  { id: 'sus4', label: 'sus4' },
  { id: 'add9', label: 'add9' },
  { id: '6', label: '6th' },
  { id: 'flip', label: 'M⇄m' },
];

export function applyMod(c, mod) {
  switch (mod) {
    case '7': return c.s;
    case '9': return c.n;
    case 'sus4': return c.t === '7' ? '7sus4' : 'sus4';
    case 'add9': return isMinorQ(c.t) || c.t === 'dim' ? 'madd9' : 'add9';
    case '6': return isMinorQ(c.t) ? 'm6' : '6';
    case 'flip': return c.t === '' || c.t === '7' ? 'm' : '';
    default: return c.t;
  }
}

// 進行プリセット（メジャーキー基準のオフセット・質・拍数・ベース）
export const PROGRESSIONS = [
  { id: 'oudou', name: '王道進行', sub: 'IV–V–iii–vi', mood: '切なく前向き', seq: [[5, 'M7', 4], [7, '7', 4], [4, 'm7', 4], [9, 'm', 4]] },
  { id: 'marusa', name: '丸サ進行', sub: 'IVM7–III7–vi7–v7 I7', mood: 'おしゃれで夜っぽい', seq: [[5, 'M7', 4], [4, '7', 4], [9, 'm7', 4], [7, 'm7', 2], [0, '7', 2]] },
  { id: 'canon', name: 'カノン進行', sub: 'I–V–vi–iii–IV–I–IV–V', mood: '王道の感動', seq: [[0, '', 2], [7, '', 2, 11], [9, 'm', 2], [4, 'm', 2, 7], [5, '', 2], [0, '', 2, 4], [5, '', 2], [7, '', 2]] },
  { id: 'komuro', name: '小室進行', sub: 'vi–IV–V–I', mood: '疾走感と哀愁', seq: [[9, 'm', 4], [5, '', 4], [7, '', 4], [0, '', 4]] },
  { id: 'axis', name: 'アクシス', sub: 'I–V–vi–IV', mood: '明るく大きい', seq: [[0, '', 4], [7, '', 4], [9, 'm', 4], [5, '', 4]] },
  { id: 'sdm', name: 'サブドミナントマイナー', sub: 'I–IV–iv–I', mood: 'エモい余韻', seq: [[0, 'M7', 4], [5, 'M7', 4], [5, 'm6', 4], [0, 'M7', 4]] },
  { id: 'lofi', name: 'Lo-fi 2-5-1', sub: 'ii9–V9–IM9–vi7', mood: '夜更けのチル', seq: [[2, 'm9', 4], [7, '9', 4], [0, 'M9', 4], [9, 'm7', 4]] },
  { id: 'junkan', name: '循環コード', sub: 'I–vi–ii–V', mood: 'なつかしい', seq: [[0, 'M7', 4], [9, 'm7', 4], [2, 'm7', 4], [7, '7', 4]] },
  { id: 'descend', name: 'ベース下降', sub: 'I–V/VII–vi–I/V', mood: 'ドラマチック', seq: [[0, '', 4], [7, '', 4, 11], [9, 'm', 4], [0, '', 4, 7], [5, '', 4], [0, '', 4, 4], [2, 'm7', 4], [7, '7', 4]] },
];

export function chordPcs(root, qual) {
  return (QUALS[qual] || QUALS['']).map((i) => pc(root + i));
}

// ── ピアノ：直前の和音から近い転回形を選ぶ（ボイスリーディング） ──
export function pianoVoicing(root, qual, prev = null, bass = null, center = 64) {
  const ivs = QUALS[qual] || QUALS[''];
  const pcs = [...new Set(ivs.map((i) => pc(root + i)))];
  const cands = [];
  for (let k = 0; k < pcs.length; k++) {
    for (let base = 52; base <= 66; base++) {
      if (pc(base) !== pcs[k]) continue;
      const notes = [base];
      let cur = base;
      for (let j = 1; j < pcs.length; j++) {
        const want = pcs[(k + j) % pcs.length];
        let n = cur + 1;
        while (pc(n) !== want) n++;
        notes.push(n); cur = n;
      }
      if (notes[notes.length - 1] > 81) continue;
      cands.push(notes);
    }
  }
  let best = cands[0], bestC = Infinity;
  for (const c of cands) {
    let cost;
    const cen = c.reduce((a, b) => a + b, 0) / c.length;
    if (prev && prev.length) {
      cost = 0;
      const n = Math.max(c.length, prev.length);
      for (let i = 0; i < n; i++) cost += Math.abs((c[Math.min(i, c.length - 1)]) - (prev[Math.min(i, prev.length - 1)]));
      cost += Math.abs(cen - center) * 0.35;
    } else cost = Math.abs(cen - center);
    if (cost < bestC) { bestC = cost; best = c; }
  }
  let b = pc(bass != null ? bass : root) + 36;
  if (b > 45) b -= 12;
  const lh = [b, b + 12];
  return { lh, rh: best, all: [...lh, ...best] };
}

// ── ギター：標準チューニングで押さえられる形を探す ──
export const TUNING = [40, 45, 50, 55, 59, 64];
const gCache = new Map();
export function guitarVoicing(root, qual, bass = null) {
  const key = root + '|' + qual + '|' + bass;
  if (gCache.has(key)) return gCache.get(key);
  const ivs = QUALS[qual] || QUALS[''];
  const pcsAll = [...new Set(ivs.map((i) => pc(root + i)))];
  const fifth = pc(root + 7);
  const bassPc = pc(bass != null ? bass : root);
  let required = pcsAll.filter((p) => !(pcsAll.length >= 4 && p === fifth));
  if (!required.includes(pc(root))) required.push(pc(root));
  const set = new Set(pcsAll);
  if (bass != null) set.add(bassPc);

  let best = null, bestS = Infinity;
  const tryFind = (minStrings) => {
    for (let p = 0; p <= 9; p++) {
      const lo = p === 0 ? 1 : p, hi = lo + 3;
      const opts = TUNING.map((open, si) => {
        const o = [-1];
        if (set.has(pc(open))) o.push(0);
        for (let f = lo; f <= hi; f++) if (set.has(pc(open + f))) o.push(f);
        return o;
      });
      const cur = [0, 0, 0, 0, 0, 0];
      const rec = (si) => {
        if (si === 6) { evaluate(cur.slice(), p); return; }
        for (const f of opts[si]) { cur[si] = f; rec(si + 1); }
      };
      rec(0);
    }
    function evaluate(fr) {
      const sounding = fr.map((f, i) => (f >= 0 ? i : -1)).filter((i) => i >= 0);
      if (sounding.length < minStrings) return;
      const first = sounding[0];
      if (pc(TUNING[first] + fr[first]) !== bassPc) return;
      let internal = 0;
      for (let i = first; i <= 5; i++) if (fr[i] < 0) internal++;
      if (internal > 1) return;
      const have = new Set(sounding.map((i) => pc(TUNING[i] + fr[i])));
      for (const r of required) if (!have.has(r)) return;
      const fretted = sounding.filter((i) => fr[i] > 0);
      const opens = sounding.length - fretted.length;
      let minF = 99, maxF = 0;
      for (const i of fretted) { minF = Math.min(minF, fr[i]); maxF = Math.max(maxF, fr[i]); }
      if (!fretted.length) minF = 0;
      const span = fretted.length ? maxF - minF : 0;
      if (span > 3) return;
      let fingers = fretted.length;
      let barre = false;
      if (fingers > 4) {
        const bStart = fretted.find((i) => fr[i] === minF);
        for (let i = bStart; i <= 5; i++) if (fr[i] === 0) return;
        fingers = 1 + fretted.filter((i) => fr[i] > minF).length;
        if (fingers > 4) return;
        barre = true;
      }
      let s = minF * 1.15 + span * 0.5 + (6 - sounding.length) * 0.8 + internal * 2.2 - opens * 0.3 + fingers * 0.2;
      if (!have.has(fifth) && pcsAll.includes(fifth)) s += 0.4;
      if (first > 1) s += 0.9;
      if (minF > 7) s += 1.5;
      if (barre) s += 0.3;
      if (s < bestS) { bestS = s; best = { frets: fr, base: Math.max(1, fretted.length ? minF : 1), barre: barre ? minF : 0 }; }
    }
  };
  tryFind(4);
  if (!best) { required = required.filter((r) => r !== fifth); tryFind(3); }
  if (!best) {
    // 最後の手段：4〜1弦で積む
    const fr = [-1, -1, -1, -1, -1, -1];
    best = { frets: fr, base: 1, barre: 0 };
    const v = pianoVoicing(root, qual).rh;
    v.slice(0, 4).forEach((n, i) => {
      const si = 2 + i; let f = n - TUNING[si];
      while (f < 0) f += 12; while (f > 12) f -= 12;
      fr[si] = f;
    });
  }
  best.notes = best.frets.map((f, i) => (f >= 0 ? TUNING[i] + f : null)).filter((n) => n != null);
  gCache.set(key, best);
  return best;
}

// ── ベース：4弦の低いところ（E1〜D♯2）に根音 ──
export function bassNote(root, bass = null) {
  let n = pc(bass != null ? bass : root) + 24;
  if (n < 28) n += 12;
  return n;
}

// ── 鳴っている音からコード名を当てる ──
const DETECT_ORDER = ['', 'm', '7', 'M7', 'm7', 'sus4', 'sus2', 'dim', 'aug', 'm7♭5', 'dim7', '6', 'm6', 'add9', 'madd9', '9', 'M9', 'm9', '7sus4', 'mM7'];
export function detectChord(midis, key = 0, mode = 'major') {
  if (!midis || midis.length < 2) return midis && midis.length === 1 ? noteName(midis[0], key, mode) : '';
  const low = Math.min(...midis);
  const set = new Set(midis.map(pc));
  let best = null, bestS = -1;
  for (const r of set) {
    for (const q of DETECT_ORDER) {
      const tpl = new Set(QUALS[q].map((i) => pc(r + i)));
      let hit = 0, miss = 0;
      for (const p of set) if (tpl.has(p)) hit++; else miss++;
      let lacking = 0;
      for (const p of tpl) if (!set.has(p)) lacking++;
      if (miss) continue;
      const fifthMissing = lacking === 1 && !set.has(pc(r + 7)) && tpl.has(pc(r + 7));
      if (lacking && !fifthMissing) continue;
      const s = hit * 10 - lacking * 3 + (pc(low) === r ? 4 : 0) - DETECT_ORDER.indexOf(q) * 0.1;
      if (s > bestS) { bestS = s; best = { r, q }; }
    }
  }
  if (!best) return '';
  return chordName(best.r, best.q, key, mode, pc(low) !== best.r ? low : null);
}

export function scalePcs(key, mode) {
  const ivs = mode === 'minor' ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11];
  return new Set(ivs.map((i) => pc(key + i)));
}
