// JS 側の小さな DSP：双二次フィルタ・キャビネット IR・リバーブ IR・歪みカーブ
// どれも同期で作れるので、リアルタイムでも書き出し（オフライン）でも同じ音になる。

export function biquad(type, f, Q, gainDb, sr) {
  const A = Math.pow(10, gainDb / 40);
  const w = (2 * Math.PI * Math.min(f, sr * 0.49)) / sr;
  const cw = Math.cos(w), sw = Math.sin(w);
  const alpha = sw / (2 * Q);
  let b0, b1, b2, a0, a1, a2;
  switch (type) {
    case 'lowpass': b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = (1 - cw) / 2; a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha; break;
    case 'highpass': b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = (1 + cw) / 2; a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha; break;
    case 'peaking': b0 = 1 + alpha * A; b1 = -2 * cw; b2 = 1 - alpha * A; a0 = 1 + alpha / A; a1 = -2 * cw; a2 = 1 - alpha / A; break;
    case 'highshelf': {
      const s = 2 * Math.sqrt(A) * alpha;
      b0 = A * ((A + 1) + (A - 1) * cw + s); b1 = -2 * A * ((A - 1) + (A + 1) * cw); b2 = A * ((A + 1) + (A - 1) * cw - s);
      a0 = (A + 1) - (A - 1) * cw + s; a1 = 2 * ((A - 1) - (A + 1) * cw); a2 = (A + 1) - (A - 1) * cw - s; break;
    }
    case 'lowshelf': {
      const s = 2 * Math.sqrt(A) * alpha;
      b0 = A * ((A + 1) - (A - 1) * cw + s); b1 = 2 * A * ((A - 1) - (A + 1) * cw); b2 = A * ((A + 1) - (A - 1) * cw - s);
      a0 = (A + 1) + (A - 1) * cw + s; a1 = -2 * ((A - 1) + (A + 1) * cw); a2 = (A + 1) + (A - 1) * cw - s; break;
    }
    default: b0 = 1; b1 = 0; b2 = 0; a0 = 1; a1 = 0; a2 = 0;
  }
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
}

export function runBiquad(x, c) {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const xi = x[i];
    const y = c.b0 * xi + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
    x2 = x1; x1 = xi; y2 = y1; y1 = y;
    x[i] = y;
  }
  return x;
}

function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const CAB_MODELS = {
  '1x12': { name: '1×12 OPEN BACK', jp: 'オープン 1×12', hp: 85, res: [115, 5, 1.3], peaks: [[1900, 3, 1.3], [3300, 2.5, 1.8]], notch: [[720, -3, 1.4]], lp: 5600, room: 0.22 },
  '2x12': { name: '2×12 VINTAGE', jp: 'ヴィンテージ 2×12', hp: 78, res: [105, 5, 1.1], peaks: [[2300, 4, 1.4], [3700, 2, 2]], notch: [[950, -3, 1.2]], lp: 5400, room: 0.16 },
  '4x12': { name: '4×12 CLOSED', jp: 'クローズド 4×12', hp: 72, res: [92, 6, 1.0], peaks: [[1500, 2, 1], [2900, 4.5, 1.6]], notch: [[420, -4, 1.3]], lp: 4800, room: 0.1 },
  '8x10': { name: '8×10 BASS', jp: 'ベース 8×10', hp: 38, res: [68, 4, 0.9], peaks: [[1100, 2, 1]], notch: [[320, -2, 1]], lp: 4200, room: 0.08 },
  '1x15': { name: '1×15 DEEP', jp: 'ディープ 1×15', hp: 34, res: [58, 5, 0.9], peaks: [[800, 2, 1]], notch: [[450, -3, 1]], lp: 3200, room: 0.12 },
};

const irCache = new Map();
export function makeCabIR(model, mic = 'center', sr = 48000) {
  const key = model + '|' + mic + '|' + sr;
  if (irCache.has(key)) return irCache.get(key);
  const M = CAB_MODELS[model] || CAB_MODELS['2x12'];
  const len = Math.round(sr * 0.09);
  const x = new Float32Array(len);
  const r = prng(model.length * 31 + (mic === 'edge' ? 7 : 3));
  x[0] = 1;
  // コーンの分割振動っぽい細かい成分
  for (let i = 1; i < Math.round(sr * 0.006); i++) x[i] += (r() * 2 - 1) * 0.22 * Math.exp(-i / (sr * 0.0012));
  // 箱の背面・側面の反射
  const refl = [[0.0021, 0.32], [0.0047, -0.18], [0.0083, 0.11], [0.013, -0.06]];
  for (const [t, g] of refl) { const i = Math.round(t * sr); if (i < len) x[i] += g; }
  runBiquad(x, biquad('highpass', M.hp, 0.9, 0, sr));
  runBiquad(x, biquad('highpass', M.hp * 0.8, 0.6, 0, sr));
  runBiquad(x, biquad('peaking', M.res[0], M.res[2], M.res[1], sr));
  for (const [f, g, q] of M.peaks) runBiquad(x, biquad('peaking', f, q, mic === 'edge' ? g - 2.5 : g, sr));
  for (const [f, g, q] of M.notch) runBiquad(x, biquad('peaking', f, q, g, sr));
  const lp = mic === 'edge' ? M.lp * 0.7 : M.lp;
  runBiquad(x, biquad('lowpass', lp, 0.75, 0, sr));
  runBiquad(x, biquad('lowpass', lp * 1.18, 0.55, 0, sr));
  if (mic === 'edge') runBiquad(x, biquad('lowshelf', 200, 0.7, 1.5, sr));
  // 部屋鳴り（ステレオに広げる）
  const L = x, R = x.slice();
  const roomLen = Math.round(sr * 0.06);
  for (let i = 0; i < roomLen && i + 40 < len; i++) {
    const e = Math.exp(-i / (sr * 0.018)) * M.room * 0.25;
    L[i + 40] += (r() * 2 - 1) * e;
    R[i + 55 < len ? i + 55 : i + 40] += (r() * 2 - 1) * e;
  }
  const buf = new AudioBuffer({ length: len, numberOfChannels: 2, sampleRate: sr });
  buf.copyToChannel(L, 0);
  buf.copyToChannel(R, 1);
  irCache.set(key, buf);
  return buf;
}

const revCache = new Map();
export function makeReverbIR(sr, seconds = 2.6, tone = 0.5, seed = 1) {
  const key = [sr, seconds.toFixed(2), tone.toFixed(2), seed].join('|');
  if (revCache.has(key)) return revCache.get(key);
  const len = Math.round(sr * Math.min(12, seconds * 1.15 + 0.1));
  const buf = new AudioBuffer({ length: len, numberOfChannels: 2, sampleRate: sr });
  for (let ch = 0; ch < 2; ch++) {
    const r = prng(seed * 977 + ch * 131);
    const d = new Float32Array(len);
    // 初期反射
    const taps = 14;
    for (let i = 0; i < taps; i++) {
      const t = 0.007 + r() * 0.075;
      const idx = Math.round(t * sr);
      if (idx < len) d[idx] += (r() * 2 - 1) * 0.55 * (1 - t * 8);
    }
    // 残響：時間とともに暗くなるノイズ
    let lp = 0;
    const fHi = 2500 + tone * 13000, fLo = 900 + tone * 3200;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const amp = Math.pow(10, (-3 * t) / seconds);
      const fc = fHi + (fLo - fHi) * Math.min(1, t / seconds);
      const k = 1 - Math.exp((-2 * Math.PI * fc) / sr);
      lp += k * ((r() * 2 - 1) - lp);
      const fadeIn = Math.min(1, t / 0.012);
      d[i] += lp * amp * fadeIn * 0.9;
    }
    buf.copyToChannel(d, ch);
  }
  revCache.set(key, buf);
  if (revCache.size > 24) revCache.delete(revCache.keys().next().value);
  return buf;
}

const curveCache = new Map();
export function curve(kind, n = 8192) {
  if (curveCache.has(kind)) return curveCache.get(kind);
  const c = new Float32Array(n);
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    let y;
    switch (kind) {
      case 'soft': y = Math.tanh(1.6 * x); break;
      case 'tube': y = x >= 0 ? Math.tanh(1.35 * x) : Math.tanh(1.9 * x) * 0.92; break;
      case 'hard': { const p = 2.6; y = (2.2 * x) / Math.pow(1 + Math.pow(Math.abs(2.2 * x), p), 1 / p); break; }
      case 'fuzz': y = x >= 0 ? 1 - Math.exp(-7 * x) : -(1 - Math.exp(4.2 * x)) * 0.72; break;
      case 'power': y = Math.tanh(1.15 * x) * 0.9 + 0.1 * x; break;
      case 'diode': y = x >= 0 ? Math.tanh(2.2 * x) : Math.tanh(2.2 * x) * 0.95; break;
      default: y = x;
    }
    c[i] = y;
    peak = Math.max(peak, Math.abs(y));
  }
  for (let i = 0; i < n; i++) c[i] /= peak;
  // 0 入力で 0 出力にそろえる（直流を出さない）
  const mid = c[(n - 1) >> 1];
  if (Math.abs(mid) > 1e-6) for (let i = 0; i < n; i++) c[i] -= mid;
  curveCache.set(kind, c);
  return c;
}
