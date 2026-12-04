// 手続き生成テクスチャ（つなぎ目なしで敷き詰められる）
// 胡桃材・ヘアライン金属・レザー。画像ファイルを持たずに高級感を出す。

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeNoise(seed) {
  const r = rng(seed);
  const perm = new Uint16Array(1024);
  const vals = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) { perm[i] = i; vals[i] = r(); }
  for (let i = 1023; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
  const hash = (x, y) => vals[perm[(perm[x & 1023] + y) & 1023]];
  const mod = (a, n) => ((a % n) + n) % n;
  // 周期 px, py を持つ値ノイズ
  return function noise(x, y, px, py) {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const fx = x - x0, fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const xa = mod(x0, px), xb = mod(x0 + 1, px), ya = mod(y0, py), yb = mod(y0 + 1, py);
    const a = hash(xa, ya), b = hash(xb, ya), c = hash(xa, yb), d = hash(xb, yb);
    return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy;
  };
}

function fbm(n, x, y, px, py, oct) {
  let s = 0, amp = 0.5, tot = 0;
  for (let o = 0; o < oct; o++) {
    const f = 1 << o;
    s += amp * n(x * f, y * f, px * f, py * f);
    tot += amp; amp *= 0.5;
  }
  return s / tot;
}

function canvas(w, hgt) {
  const c = document.createElement('canvas');
  c.width = w; c.height = hgt;
  return c;
}

const toURL = (c, type = 'image/png', q) =>
  new Promise((res) => c.toBlob((b) => res(URL.createObjectURL(b)), type, q));

function wood(w, hgt, pal, seed) {
  const c = canvas(w, hgt);
  const g = c.getContext('2d');
  const img = g.createImageData(w, hgt);
  const d = img.data;
  const n = makeNoise(seed);
  for (let j = 0; j < hgt; j++) {
    const v = j / hgt;
    for (let i = 0; i < w; i++) {
      const u = i / w;
      const warp = fbm(n, u * 2, v * 5, 2, 5, 4);
      const rings = v * 11 + warp * 3.4 + fbm(n, u * 1, v * 2, 1, 2, 2) * 1.6;
      let stripe = 0.5 + 0.5 * Math.sin(rings * Math.PI * 2);
      stripe = Math.pow(stripe, 2.4);
      const fib = fbm(n, u * 2, v * 120, 2, 120, 2);
      const pore = n(u * 96, v * 300, 96, 300);
      const t = stripe * 0.78;
      let r = pal.mid[0] + (pal.dark[0] - pal.mid[0]) * t;
      let gg = pal.mid[1] + (pal.dark[1] - pal.mid[1]) * t;
      let b = pal.mid[2] + (pal.dark[2] - pal.mid[2]) * t;
      const f = (fib - 0.5) * 0.9;
      r += (pal.light[0] - r) * Math.max(0, f) - r * Math.max(0, -f) * 0.6;
      gg += (pal.light[1] - gg) * Math.max(0, f) - gg * Math.max(0, -f) * 0.6;
      b += (pal.light[2] - b) * Math.max(0, f) - b * Math.max(0, -f) * 0.6;
      if (pore > 0.86) { const k = 1 - (pore - 0.86) * 2.2; r *= k; gg *= k; b *= k; }
      const o = (j * w + i) * 4;
      d[o] = r; d[o + 1] = gg; d[o + 2] = b; d[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

function brushed(w, hgt, seed, strength = 0.34) {
  const c = canvas(w, hgt);
  const g = c.getContext('2d');
  const img = g.createImageData(w, hgt);
  const d = img.data;
  const n = makeNoise(seed);
  for (let j = 0; j < hgt; j++) {
    const v = j / hgt;
    for (let i = 0; i < w; i++) {
      const u = i / w;
      const s = fbm(n, u * 3, v * 160, 3, 160, 3) * 0.75 + n(u * 512, v * 256, 512, 256) * 0.25;
      const l = s - 0.5;
      const o = (j * w + i) * 4;
      const val = l > 0 ? 255 : 0;
      d[o] = val; d[o + 1] = val; d[o + 2] = val;
      d[o + 3] = Math.min(255, Math.abs(l) * 255 * strength * 2);
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

function leather(w, hgt, seed) {
  const c = canvas(w, hgt);
  const g = c.getContext('2d');
  const img = g.createImageData(w, hgt);
  const d = img.data;
  const n = makeNoise(seed);
  for (let j = 0; j < hgt; j++) {
    for (let i = 0; i < w; i++) {
      const u = i / w, v = j / hgt;
      const a = fbm(n, u * 24, v * 24, 24, 24, 3);
      const b = n(u * 90, v * 90, 90, 90);
      const l = (a - 0.5) * 1.4 + (b - 0.5) * 0.5;
      const o = (j * w + i) * 4;
      const val = l > 0 ? 255 : 0;
      d[o] = val; d[o + 1] = val; d[o + 2] = val;
      d[o + 3] = Math.min(255, Math.abs(l) * 120);
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

// 金属の微細なノイズ（ペダルの塗装用・ラメ）
function flake(w, seed) {
  const c = canvas(w, w);
  const g = c.getContext('2d');
  const img = g.createImageData(w, w);
  const d = img.data;
  const r = rng(seed);
  for (let i = 0; i < w * w; i++) {
    const v = r();
    const o = i * 4;
    const on = v > 0.9;
    d[o] = d[o + 1] = d[o + 2] = on ? 255 : 0;
    d[o + 3] = on ? (v - 0.9) * 900 : r() * 22;
  }
  g.putImageData(img, 0, 0);
  return c;
}

export const TEX = {};

export async function initTextures() {
  const root = document.documentElement.style;
  const walnut = wood(512, 512, { light: [150, 98, 58], mid: [92, 57, 33], dark: [38, 22, 12] }, 7);
  const rosewood = wood(512, 512, { light: [128, 64, 44], mid: [74, 34, 24], dark: [30, 12, 9] }, 21);
  const [w1, w2, b1, l1, f1] = await Promise.all([
    toURL(walnut, 'image/jpeg', 0.9),
    toURL(rosewood, 'image/jpeg', 0.9),
    toURL(brushed(512, 256, 3)),
    toURL(leather(256, 256, 11)),
    toURL(flake(128, 5)),
  ]);
  Object.assign(TEX, { walnut: w1, rosewood: w2, brushed: b1, leather: l1, flake: f1, walnutCanvas: walnut });
  root.setProperty('--tex-wood', `url(${w1})`);
  root.setProperty('--tex-rosewood', `url(${w2})`);
  root.setProperty('--tex-brushed', `url(${b1})`);
  root.setProperty('--tex-leather', `url(${l1})`);
  root.setProperty('--tex-flake', `url(${f1})`);
}
