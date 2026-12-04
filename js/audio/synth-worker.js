// 楽器音の生成（別スレッド）。サンプル音源を持たずに、物理寄りの計算で 1 音ずつ作る。
//  piano   : 部分音の加算合成（弦の不協和性・打弦位置・複数弦のうなり・二段減衰・ハンマー音）
//  guitar  : 拡張カープラス・ストロング（ピック位置・胴鳴り）
//  eguitar : 同上（ピックアップ位置の櫛形・長いサステイン）
//  bass    : 同上（指弾き・低域の補強）

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function finish(chans, sr, target, fadeSec) {
  let peak = 0;
  for (const c of chans) for (let i = 0; i < c.length; i++) { const a = Math.abs(c[i]); if (a > peak) peak = a; }
  const k = peak > 0 ? target / peak : 1;
  const fade = Math.floor(fadeSec * sr);
  for (const c of chans) {
    const N = c.length;
    for (let i = 0; i < N; i++) c[i] *= k;
    for (let i = 0; i < fade && i < N; i++) {
      const g = i / fade;
      c[N - 1 - i] *= g * g;
    }
  }
  return chans;
}

function piano(m, sr) {
  const rnd = mulberry32(m * 7919 + 13);
  const f0 = mtof(m);
  const tauSlow = 15 * Math.pow(2, -(m - 21) / 19);
  const len = Math.min(6, Math.max(1.6, tauSlow * 1.8));
  const N = Math.floor(len * sr);
  const L = new Float32Array(N), R = new Float32Array(N);
  const B = 0.00007 * Math.exp(0.05 * (m - 21));
  const nyq = Math.min(sr * 0.45, 18000);
  const strike = 1 / (7.5 + ((m - 21) / 87) * 4.5);
  const nStr = m < 33 ? 1 : m < 46 ? 2 : 3;
  const det = nStr === 1 ? [0] : nStr === 2 ? [-0.8, 0.8] : [-1.0, 0.12, 0.95];
  for (let i = 0; i < det.length; i++) det[i] *= 0.7 + rnd() * 0.6;
  const panS = nStr === 1 ? [0.5] : nStr === 2 ? [0.3, 0.7] : [0.22, 0.5, 0.78];
  const notePan = 0.5 + ((m - 64) / 44) * 0.32;
  const roll = 5200 + (m - 21) * 45;

  for (let p = 1; p <= 90; p++) {
    const fp = p * f0 * Math.sqrt(1 + B * p * p);
    if (fp > nyq) break;
    let a = Math.sin(Math.PI * p * strike) / Math.pow(p, 0.82);
    a *= 1 / (1 + Math.pow(fp / roll, 2));
    if (p === 1 && f0 < 120) a *= 0.55 + f0 / 270;
    if (p === 2 && f0 < 80) a *= 1.25;
    if (Math.abs(a) < 0.0012) continue;
    const tauP = tauSlow / (1 + 0.05 * (p - 1) + fp / 2800);
    const tauF = tauP * (0.14 + 0.06 * rnd());
    const ns = p <= 12 ? nStr : 1;
    for (let s = 0; s < ns; s++) {
      const cents = ns === 1 ? 0 : det[s] * (1 + p * 0.015);
      const f = fp * Math.pow(2, cents / 1200);
      const w = (2 * Math.PI * f) / sr;
      const c = 2 * Math.cos(w);
      let y1 = Math.sin(-w), y2 = Math.sin(-2 * w);
      const pan = ns === 1 ? notePan : clamp(notePan + (panS[s] - 0.5) * 0.55, 0, 1);
      const gL = Math.cos((pan * Math.PI) / 2), gR = Math.sin((pan * Math.PI) / 2);
      const amp = a / ns;
      const aL = amp * gL, aR = amp * gR;
      let e1 = 0.6, e2 = 0.4;
      const d1 = Math.exp(-1 / (tauF * sr)), d2 = Math.exp(-1 / (tauP * sr));
      const thr = 0.00002 / Math.abs(amp);
      for (let n = 0; n < N; n++) {
        const y = c * y1 - y2; y2 = y1; y1 = y;
        const env = e1 + e2; e1 *= d1; e2 *= d2;
        const v = y * env;
        L[n] += v * aL; R[n] += v * aR;
        if ((n & 511) === 0 && env < thr) break;
      }
    }
  }
  // ハンマーが弦に触れている時間ぶん、立ち上がりをやわらげる
  const att = Math.max(8, Math.floor(sr * (0.0026 - ((m - 21) / 87) * 0.0018)));
  for (let n = 0; n < att && n < N; n++) {
    const g = 0.5 - 0.5 * Math.cos((Math.PI * n) / att);
    L[n] *= g; R[n] *= g;
  }
  // ハンマーのノック音と響板の「ドン」
  const knockLen = Math.floor(sr * 0.05);
  let lp = 0, lp2 = 0;
  const bpF = Math.min(6500, f0 * 4 + 900);
  const k = 1 - Math.exp((-2 * Math.PI * bpF) / sr);
  const tw = (2 * Math.PI * 92) / sr;
  let peakTone = 0;
  for (let n = 0; n < Math.min(N, sr * 0.2); n++) peakTone = Math.max(peakTone, Math.abs(L[n]), Math.abs(R[n]));
  const ampK = peakTone * 0.16 * (1 - ((m - 21) / 87) * 0.35);
  for (let n = 0; n < knockLen && n < N; n++) {
    const t = n / sr;
    const nz = rnd() * 2 - 1;
    lp += k * (nz - lp);
    lp2 += k * (lp - lp2);
    const v = (lp - lp2) * 2.2 * Math.exp(-t / 0.005) * ampK + Math.sin(tw * n) * Math.exp(-t / 0.028) * ampK * (m < 72 ? 0.8 : 0.35);
    L[n] += v; R[n] += v * 0.96;
  }
  const target = 0.6 * (m > 72 ? 1 - ((m - 72) / 36) * 0.32 : 1) * (m < 33 ? 0.92 : 1);
  return finish([L, R], sr, target, 0.35);
}

const PRESETS = {
  guitar: { t60: 5.2, slope: 22, bright: 0.5, pick: 0.13, S: 0.46, body: true, pickup: 0, lenMax: 4.2, sub: 0, seed: 3 },
  eguitar: { t60: 8.5, slope: 26, bright: 0.72, pick: 0.11, S: 0.38, body: false, pickup: 0.115, lenMax: 4.8, sub: 0, seed: 5 },
  bass: { t60: 7, slope: 32, bright: 0.22, pick: 0.21, S: 0.5, body: false, pickup: 0.19, lenMax: 4.6, sub: 0.32, seed: 9 },
};

function pluck(m, sr, P) {
  const rnd = mulberry32(m * 104729 + P.seed);
  const f0 = mtof(m);
  const T60 = P.t60 * Math.pow(2, -(m - 40) / P.slope);
  const len = clamp(T60 * 0.78, 1.3, P.lenMax);
  const N = Math.floor(len * sr);
  const out = new Float32Array(N);
  const S = P.S;
  const P0 = sr / f0;
  let D = Math.floor(P0 - S - 0.0001);
  let frac = P0 - S - D;
  if (frac < 0.15) { D -= 1; frac += 1; }
  const C = (1 - frac) / (1 + frac);
  const g = Math.pow(10, -3 / (f0 * T60));
  // 励振：ノイズを明るさで濾し、ピック位置の櫛形で倍音を削る
  const ring = new Float64Array(D);
  let lp = 0;
  for (let i = 0; i < D; i++) { lp += P.bright * ((rnd() * 2 - 1) - lp); ring[i] = lp; }
  const pd = Math.max(1, Math.round(P.pick * D));
  for (let i = D - 1; i >= pd; i--) ring[i] -= ring[i - pd];
  let mean = 0;
  for (let i = 0; i < D; i++) mean += ring[i];
  mean /= D;
  for (let i = 0; i < D; i++) ring[i] -= mean;

  let idx = 0, prevX = 0, apIn = 0, apOut = 0;
  for (let n = 0; n < N; n++) {
    const x = ring[idx];
    const lf = (1 - S) * x + S * prevX; prevX = x;
    const ap = C * lf + apIn - C * apOut; apIn = lf; apOut = ap;
    ring[idx] = g * ap;
    idx++; if (idx >= D) idx = 0;
    out[n] = x;
  }
  // ピックアップ位置
  if (P.pickup > 0) {
    const pk = Math.max(1, Math.round(P.pickup * P0));
    for (let n = N - 1; n >= pk; n--) out[n] -= out[n - pk] * 0.92;
  }
  // 低域の補強（ベース）
  if (P.sub > 0) {
    const w = (2 * Math.PI * f0) / sr;
    const d = Math.exp(-1 / (T60 * 0.18 * sr));
    let e = 1, pk = 0;
    for (let n = 0; n < Math.min(N, 4000); n++) pk = Math.max(pk, Math.abs(out[n]));
    const a = pk * P.sub;
    for (let n = 0; n < N; n++) {
      const att = n < 200 ? n / 200 : 1;
      out[n] += Math.sin(w * n) * e * a * att; e *= d;
    }
  }
  // アコギの胴鳴り：共鳴体を並列に
  if (P.body) {
    const modes = [[98, 9, 0.55], [196, 12, 0.32], [248, 18, 0.22], [395, 26, 0.18], [540, 40, 0.12], [1100, 90, 0.05]];
    const src = out.slice();
    for (const [f, bw, gain] of modes) {
      const r = Math.exp((-Math.PI * bw) / sr);
      const w = (2 * Math.PI * f) / sr;
      const a1 = 2 * r * Math.cos(w), a2 = -r * r;
      const b0 = (1 - r) * 2 * Math.sin(w) * gain * 1.6; // 共鳴点で gain×1.6 倍
      let y1 = 0, y2 = 0;
      for (let n = 0; n < N; n++) {
        const y = b0 * src[n] + a1 * y1 + a2 * y2;
        y2 = y1; y1 = y;
        out[n] += y;
      }
    }
  }
  // 直流カット
  let px = 0, py = 0;
  const R = 1 - (2 * Math.PI * 18) / sr;
  for (let n = 0; n < N; n++) { const y = out[n] - px + R * py; px = out[n]; py = y; out[n] = y; }
  // 立ち上がりのクリック除去
  for (let n = 0; n < 24 && n < N; n++) out[n] *= n / 24;
  return finish([out], sr, P === PRESETS.bass ? 0.62 : 0.58, 0.3);
}

self.onmessage = (e) => {
  const { id, type, midi, sr } = e.data;
  let chans;
  try {
    if (type === 'piano') chans = piano(midi, sr);
    else chans = pluck(midi, sr, PRESETS[type] || PRESETS.guitar);
  } catch (err) {
    self.postMessage({ id, error: String(err) });
    return;
  }
  self.postMessage({ id, chans }, chans.map((c) => c.buffer));
};
