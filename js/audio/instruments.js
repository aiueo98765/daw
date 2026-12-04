// 楽器バンクと発音プレイヤー
//  ふだんは samples/ の生音（実物の録音）を鳴らす。読めなかった音だけ、ワーカーで作る合成音で代わりに鳴らす。
//  出どころとライセンスは samples/CREDITS.txt（どれも CC-BY 3.0）
import { clamp, mtof, dbToGain } from '../util.js';

export const INST_INFO = {
  piano: { name: 'グランドピアノ', en: 'GRAND PIANO', icon: 'piano', short: 'ピアノ' },
  guitar: { name: 'アコースティックギター', en: 'ACOUSTIC GUITAR', icon: 'guitar', short: 'アコギ' },
  eguitar: { name: 'エレキギター', en: 'ELECTRIC GUITAR', icon: 'eguitar', short: 'エレキ' },
  bass: { name: 'エレキベース', en: 'ELECTRIC BASS', icon: 'bass', short: 'ベース' },
};
const RANGES = { piano: [21, 108], guitar: [38, 81], eguitar: [36, 88], bass: [24, 76] };
const SYNTH_RANGES = { piano: [21, 108], guitar: [40, 88], eguitar: [40, 88], bass: [28, 67] };

// ── 生音サンプル ──
//  names：ファイル名（Tone.js 式の音名。Cs4 = C#4 = 61）
//  maxLen：持っておく長さ（秒）。長い録音は終わりをなだらかに消して切る（メモリ節約）
//  alt：同じ音を続けて鳴らすとき、隣のサンプルを何半音までずらして使ってよいか（同じ録音の機関銃のような連打を避ける）
const SAMPLE_SETS = {
  piano: { names: 'A0 C1 Ds1 Fs1 A1 C2 Ds2 Fs2 A2 C3 Ds3 Fs3 A3 C4 Ds4 Fs4 A4 C5 Ds5 Fs5 A5 C6 Ds6 Fs6 A6 C7 Ds7 Fs7 A7 C8', maxLen: (m) => (m < 45 ? 9 : m < 69 ? 7 : 5), alt: 0 },
  guitar: { names: 'D2 Ds2 E2 F2 Fs2 G2 Gs2 A2 As2 B2 C3 Cs3 D3 Ds3 E3 F3 Fs3 G3 Gs3 A3 As3 B3 C4 Cs4 D4 Ds4 E4 F4 Fs4 G4 Gs4 A4 As4 B4 C5 Cs5 D5', maxLen: () => 5, alt: 1 },
  eguitar: { names: 'Cs2 E2 Fs2 A2 C3 Ds3 Fs3 A3 C4 Ds4 Fs4 A4 C5 Ds5 Fs5 A5 C6', maxLen: () => 4.3, alt: 2 },
  bass: { names: 'Cs1 E1 G1 As1 Cs2 E2 G2 As2 Cs3 E3 G3 As3 Cs4 E4 G4 As4 Cs5', maxLen: () => 6, alt: 2 },
};
// 録音ごとの音量ムラを、なめらかな傾きに寄せる補正（dB）。最初の 0.5 秒の RMS を測って決めた
const SAMPLE_DB = {
  piano: { A0: 2.7, C1: 2.5, Ds1: 1.5, Fs1: 0.2, A1: 1.6, C2: 1.8, Ds2: -0.4, Fs2: -1.4, A2: -0.3, C3: -1.4, Ds3: -2.6, Fs3: 1.4, A3: 3.1, C4: -3.8, Ds4: -2.4, Fs4: -3.5, A4: -1.9, C5: 1.8, Ds5: -1.1, Fs5: -4.0, A5: -2.1, C6: 0.0, Ds6: -3.5, Fs6: -1.0, A6: 1.3, C7: -0.5, Ds7: 4.6, Fs7: 2.5, A7: 3.0, C8: 2.1 },
  guitar: { D2: -1.4, Ds2: -1.1, E2: 0.5, F2: 1.3, Fs2: 1.0, G2: 0.5, Gs2: 0.3, A2: 0.9, As2: -0.5, B2: -0.7, C3: 1.5, Cs3: 0.8, D3: -0.4, Ds3: -0.5, E3: -2.2, F3: -0.8, Fs3: -1.2, G3: -1.3, Gs3: -2.0, A3: 0.6, As3: -0.2, B3: -1.7, C4: 2.5, Cs4: 1.4, D4: 0.8, Ds4: 3.0, E4: 0.7, F4: 0, Fs4: -0.1, G4: 1.7, Gs4: -2.3, A4: -0.3, As4: 1.1, B4: 2.0, C5: -0.2, Cs5: -1.2, D5: -2.5 },
  eguitar: { Cs2: 3.4, E2: 0, Fs2: -0.3, A2: -0.5, C3: -0.1, Ds3: -1.2, Fs3: 1.2, A3: -0.8, C4: -0.4, Ds4: -1.9, Fs4: -0.2, A4: -2.8, C5: -1.0, Ds5: -2.2, Fs5: 2.5, A5: 3.4, C6: 0.8 },
  bass: { Cs1: -0.6, E1: -0.3, G1: -0.5, As1: 0.4, Cs2: 0, E2: -0.3, G2: -0.4, As2: 1.1, Cs3: 1.0, E3: 0.7, G3: 0.6, As3: -0.6, Cs4: 0.3, E4: 0.1, G4: -1.1, As4: -0.8, Cs5: 0.3 },
};
// 楽器ごとの音量。前の合成音と同じ大きさで鳴るよう、デモ曲で測って合わせる（ミックスとアンプの較正を崩さない）
const TYPE_DB = { piano: 4.0, guitar: -7.9, eguitar: -2.0, bass: -1.3 }; // 2026-12-04 デモ曲のフレーズで実測
const PCS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const nameToMidi = (n) => { const sharp = n[1] === 's'; return 12 * (+n.slice(sharp ? 2 : 1) + 1) + PCS[n[0]] + (sharp ? 1 : 0); };
const SKEYS = {}; // type → [{ m, name }]（低い順）
for (const [type, set] of Object.entries(SAMPLE_SETS)) SKEYS[type] = set.names.split(' ').map((name) => ({ m: nameToMidi(name), name })).sort((a, b) => a.m - b.m);
const sbank = { piano: new Map(), guitar: new Map(), eguitar: new Map(), bass: new Map() }; // type → (midi → AudioBuffer)
const sload = new Map(); // type|midi → Promise
const sampleFailed = new Set(); // type|midi
const altTurn = new Map(); // type|midi → 次は隣のサンプルを使うか
let decoder = null;
let loadSlots = 6;
const loadQueue = [];

function wrap(type, m) {
  const [lo, hi] = RANGES[type] || RANGES.piano;
  while (m < lo) m += 12;
  while (m > hi) m -= 12;
  return m;
}
// いちばん近いサンプルと、その次に近いサンプル
function nearest(type, m) {
  const ks = SKEYS[type];
  let i = 0;
  while (i < ks.length - 1 && Math.abs(ks[i + 1].m - m) <= Math.abs(ks[i].m - m)) i++;
  const lo = ks[i - 1], hi = ks[i + 1];
  const b = !lo ? hi : !hi ? lo : Math.abs(lo.m - m) <= Math.abs(hi.m - m) ? lo : hi;
  return [ks[i], b];
}

// 録音の頭の無音を詰め、長すぎる尻はなだらかに消して切り、音量ムラを直す
function prepare(raw, type, key) {
  const sr = raw.sampleRate;
  const nch = Math.min(2, raw.numberOfChannels);
  const src = Array.from({ length: nch }, (_, c) => raw.getChannelData(c));
  const scan = Math.min(raw.length, sr * 2);
  let pk = 0;
  for (const c of src) for (let i = 0; i < scan; i++) { const v = Math.abs(c[i]); if (v > pk) pk = v; }
  const thr = pk * 0.03;
  let on = 0;
  find: for (; on < scan; on++) for (const c of src) if (Math.abs(c[on]) > thr) break find;
  on = Math.max(0, on - Math.round(sr * 0.0015));
  const avail = raw.length - on;
  const len = Math.min(avail, Math.round(SAMPLE_SETS[type].maxLen(key.m) * sr));
  // 尻が鳴りっぱなしで終わっているか（切ったか、録音がそこで途切れているか）
  let tail = 0;
  const tn = Math.min(len, Math.round(sr * 0.1));
  for (const c of src) for (let i = on + len - tn; i < on + len; i++) tail = Math.max(tail, Math.abs(c[i]));
  const cut = len < avail || tail > pk * 0.001;
  const fadeN = cut ? Math.round(Math.min(len * 0.3, sr * (type === 'piano' ? 1.4 : 0.6))) : Math.round(sr * 0.02);
  const g = dbToGain(SAMPLE_DB[type][key.name] || 0);
  const fin = Math.round(sr * 0.0015);
  const buf = new AudioBuffer({ length: len, numberOfChannels: nch, sampleRate: sr });
  for (let c = 0; c < nch; c++) {
    const d = new Float32Array(len);
    d.set(src[c].subarray(on, on + len));
    for (let i = 0; i < len; i++) d[i] *= g;
    for (let i = 0; i < fin && i < len; i++) d[i] *= i / fin;
    for (let i = 0; i < fadeN; i++) d[len - 1 - i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / fadeN);
    buf.copyToChannel(d, c);
  }
  return buf;
}

function pumpLoads() {
  while (loadSlots > 0 && loadQueue.length) {
    loadSlots--;
    const job = loadQueue.shift();
    job.run().finally(() => { loadSlots++; pumpLoads(); });
  }
}
function loadSample(type, key, urgent = false) {
  const k = type + '|' + key.m;
  let p = sload.get(k);
  if (p) {
    if (urgent) { const i = loadQueue.findIndex((j) => j.k === k); if (i > 0) loadQueue.unshift(loadQueue.splice(i, 1)[0]); }
    return p;
  }
  p = new Promise((resolve, reject) => {
    const run = async () => {
      try {
        const url = new URL(`../../samples/${type}/${key.name}.mp3`, import.meta.url);
        const res = await fetch(url);
        if (!res.ok) throw new Error(res.status + ' ' + url.pathname);
        const data = await res.arrayBuffer();
        decoder = decoder || new OfflineAudioContext(2, 1, 44100);
        const raw = await decoder.decodeAudioData(data);
        const buf = prepare(raw, type, key);
        sbank[type].set(key.m, buf);
        resolve(buf);
      } catch (e) {
        console.warn('サンプルを読めませんでした（合成音で代わりに鳴らします）', type, key.name, e);
        sampleFailed.add(k);
        reject(e);
      }
    };
    const job = { k, run };
    if (urgent) loadQueue.unshift(job); else loadQueue.push(job);
    pumpLoads();
  });
  p.catch(() => {});
  sload.set(k, p);
  return p;
}

let worker = null;
let SR = 48000;
let seq = 0;
let busy = false;
const bank = { piano: new Map(), guitar: new Map(), eguitar: new Map(), bass: new Map() };
const waiting = new Map(); // type|key → {promise, resolve, reject}
const queue = [];
const jobs = new Map();

function fit(type, m) {
  const [lo, hi] = SYNTH_RANGES[type] || SYNTH_RANGES.piano;
  while (m < lo) m += 12;
  while (m > hi) m -= 12;
  if (type === 'piano') {
    const r = clamp(21 + 3 * Math.round((m - 21) / 3), 21, 108);
    return { key: r, rate: Math.pow(2, (m - r) / 12), m };
  }
  return { key: m, rate: 1, m };
}

function pump() {
  if (busy || !queue.length || !worker) return;
  const job = queue.shift();
  if (bank[job.type].has(job.key)) { job.w.resolve(bank[job.type].get(job.key)); pump(); return; }
  busy = true;
  const id = ++seq;
  jobs.set(id, job);
  worker.postMessage({ id, type: job.type, midi: job.key, sr: SR });
}

export const instBank = {
  init(sampleRate) {
    SR = sampleRate;
  },
  // 合成音のワーカー（サンプルが読めなかったときだけ起こす）
  _worker() {
    if (!worker) {
      worker = new Worker(new URL('./synth-worker.js', import.meta.url));
      worker.onmessage = (e) => {
        const { id, chans, error } = e.data;
        const job = jobs.get(id);
        jobs.delete(id);
        busy = false;
        if (job) {
          const k = job.type + '|' + job.key;
          waiting.delete(k);
          if (chans) {
            const buf = new AudioBuffer({ length: chans[0].length, numberOfChannels: chans.length, sampleRate: SR });
            chans.forEach((c, i) => buf.copyToChannel(c, i));
            bank[job.type].set(job.key, buf);
            job.w.resolve(buf);
          } else job.w.reject(new Error(error));
        }
        pump();
      };
    }
    return worker;
  },
  _synth(type, m, urgent = false) {
    this._worker();
    const { key } = fit(type, m);
    const have = bank[type].get(key);
    if (have) return Promise.resolve(have);
    const k = type + '|' + key;
    let w = waiting.get(k);
    if (w) {
      if (urgent) {
        const i = queue.findIndex((j) => j.type === type && j.key === key);
        if (i > 0) queue.unshift(queue.splice(i, 1)[0]);
      }
      return w.promise;
    }
    w = {};
    w.promise = new Promise((res, rej) => { w.resolve = res; w.reject = rej; });
    waiting.set(k, w);
    const job = { type, key, w };
    if (urgent) queue.unshift(job); else queue.push(job);
    pump();
    return w.promise;
  },
  // 鳴らせるようにする（生音 → 読めなければ合成音）
  ensure(type, m, urgent = false) {
    const mm = wrap(type, m);
    const [a] = nearest(type, mm);
    return loadSample(type, a, urgent).catch(() => this._synth(type, mm, urgent));
  },
  // 今すぐ鳴らせる音。まだなら null を返して読み込みを急がせる
  get(type, m) {
    const mm = wrap(type, m);
    const [a, b] = nearest(type, mm);
    let key = a;
    // 同じ音の連打は、隣のサンプルと交互に（録音の個性が少し変わって自然に聞こえる）
    const lim = SAMPLE_SETS[type].alt;
    if (lim && b && Math.abs(b.m - mm) <= lim && sbank[type].has(b.m)) {
      const k = type + '|' + mm;
      const turn = !altTurn.get(k);
      altTurn.set(k, turn);
      if (turn) key = b;
    }
    const buf = sbank[type].get(key.m);
    if (buf) return { buf, rate: Math.pow(2, (mm - key.m) / 12), sample: true };
    if (sampleFailed.has(type + '|' + a.m)) {
      const f = fit(type, mm);
      const sb = bank[type].get(f.key);
      if (sb) return { buf: sb, rate: f.rate, sample: false };
    }
    this.ensure(type, mm, true);
    return null;
  },
  has(type, m) {
    const mm = wrap(type, m);
    const [a] = nearest(type, mm);
    return sbank[type].has(a.m) || (sampleFailed.has(type + '|' + a.m) && bank[type].has(fit(type, mm).key));
  },
  async ensureAll(list) { await Promise.all(list.map(([t, m]) => this.ensure(t, m, true).catch(() => null))); },
  // 起動時：ピアノから順に全部読む（合計 101 本・約 16MB）
  async prewarm(onProgress) {
    const all = [];
    for (const type of ['piano', 'guitar', 'bass', 'eguitar']) {
      const ks = SKEYS[type].slice().sort((x, y) => Math.abs(x.m - 62) - Math.abs(y.m - 62));
      for (const k of ks) all.push([type, k]);
    }
    let done = 0;
    await Promise.all(all.map(([type, k]) => loadSample(type, k).catch(() => null).then(() => { done++; onProgress && onProgress(done, all.length); })));
  },
  typeGain(type) { return dbToGain(TYPE_DB[type] || 0); },
  _debug: { sbank, sampleFailed, SKEYS, TYPE_DB },
};

function velGain(type, v) {
  if (type === 'piano') return 0.08 + 0.92 * Math.pow(v, 1.6);
  if (type === 'bass') return 0.3 + 0.7 * v;
  return 0.18 + 0.82 * v;
}
function cutoff(type, m, v, sample) {
  // 生音は録音そのものの音色を活かし、弱く弾いたときだけ丸める
  if (sample) {
    if (type === 'piano') return v >= 0.9 ? 20000 : Math.min(20000, mtof(m) * (2.2 + 34 * v * v) + 600);
    if (type === 'bass') return 600 + 7000 * Math.pow(v, 1.3);
    if (type === 'eguitar') return 2500 + 15000 * v;
    return 1200 + 16000 * Math.pow(v, 1.5);
  }
  if (type === 'piano') return Math.min(18000, mtof(m) * (1.6 + 30 * v * v) + 350);
  if (type === 'bass') return 380 + 4200 * Math.pow(v, 1.3);
  if (type === 'eguitar') return 1500 + 12500 * v;
  return 900 + 11500 * Math.pow(v, 1.4);
}
function relTau(type, m) {
  if (type === 'piano') return m >= 89 ? 1.6 : m < 40 ? 0.2 : 0.11;
  return 0.07;
}

export class InstPlayer {
  constructor(ctx, type, dest) {
    this.ctx = ctx;
    this.type = type;
    this.dest = dest;
    this.voices = new Set();
    this.live = new Map();
    this.held = new Set();
    this.sustain = false;
  }
  setType(type) { if (type !== this.type) { this.allOff(); this.type = type; } }
  play(m, vel = 0.8, when = 0, dur = null) {
    const ctx = this.ctx;
    const s = instBank.get(this.type, m);
    if (!s) return null;
    when = Math.max(when, ctx.currentTime);
    const src = ctx.createBufferSource();
    src.buffer = s.buf;
    // 毎回ほんの少しだけ音程と強さを揺らす（同じ録音の繰り返しが機械的に聞こえないように）
    const wob = this.type === 'piano' ? 1.2 : 3;
    src.playbackRate.value = s.rate * Math.pow(2, ((Math.random() * 2 - 1) * wob) / 1200);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.Q.value = 0.35;
    f.frequency.value = cutoff(this.type, m, vel, s.sample);
    const g = ctx.createGain();
    g.gain.value = velGain(this.type, vel) * (s.sample ? instBank.typeGain(this.type) : 1) * (1 + (Math.random() - 0.5) * 0.14);
    src.connect(f).connect(g);
    let pan = null;
    if (this.type !== 'piano') {
      pan = ctx.createStereoPanner();
      pan.pan.value = clamp((m - 60) / 48, -0.35, 0.35);
      g.connect(pan).connect(this.dest);
    } else g.connect(this.dest);
    src.start(when);
    const self = this;
    const v = {
      m, t: when, released: false,
      release(t, tau) {
        if (v.released && tau == null) return;
        v.released = true;
        const tt = Math.max(t ?? ctx.currentTime, ctx.currentTime);
        const tr = tau ?? relTau(self.type, m);
        try {
          g.gain.cancelScheduledValues(tt);
          g.gain.setTargetAtTime(0, tt, tr);
          src.stop(tt + tr * 9 + 0.05);
        } catch {}
      },
    };
    src.onended = () => {
      this.voices.delete(v);
      try { src.disconnect(); f.disconnect(); g.disconnect(); pan && pan.disconnect(); } catch {}
    };
    this.voices.add(v);
    if (dur != null) v.release(when + Math.max(0.02, dur));
    if (this.voices.size > 80) {
      const oldest = this.voices.values().next().value;
      oldest.release(ctx.currentTime, 0.02);
      this.voices.delete(oldest);
    }
    return v;
  }
  noteOn(m, vel = 0.8) {
    const old = this.live.get(m);
    if (old) old.release(this.ctx.currentTime, 0.03);
    this.held.delete(m);
    const v = this.play(m, vel);
    if (v) { this.live.set(m, v); return v; }
    // 音がまだ出来ていない → 出来しだい鳴らす（押している間だけ）
    const token = {};
    this.live.set(m, token);
    instBank.ensure(this.type, m, true).then(() => {
      if (this.live.get(m) === token) {
        const v2 = this.play(m, vel);
        if (v2) this.live.set(m, v2); else this.live.delete(m);
      }
    });
    return null;
  }
  noteOff(m) {
    const v = this.live.get(m);
    if (!v) return;
    if (this.sustain) { this.held.add(m); return; }
    v.release && v.release(this.ctx.currentTime);
    this.live.delete(m);
  }
  setSustain(on) {
    this.sustain = on;
    if (!on) {
      for (const m of this.held) {
        const v = this.live.get(m);
        v && v.release && v.release(this.ctx.currentTime);
        this.live.delete(m);
      }
      this.held.clear();
    }
  }
  allOff(t) {
    const tt = t ?? this.ctx.currentTime;
    for (const v of this.voices) v.release(tt, 0.04);
    this.live.clear();
    this.held.clear();
  }
}
