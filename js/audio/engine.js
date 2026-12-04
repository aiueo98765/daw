// オーディオエンジン：トラックの信号経路・マスター・再生と録音（先読みスケジューラ）
import { bus, settings, clamp, uid } from '../util.js';
import { instBank, InstPlayer } from './instruments.js';
import { Rig, rigPreset, emptyRig } from './fx.js';
import { makeReverbIR } from './dsp.js';
import { io } from './io.js';

export const WORKLET_URL = new URL('./worklets.js', import.meta.url);
const LOOKAHEAD = 0.14;

function setP(ctx, param, v, tau = 0.012) {
  if (ctx instanceof OfflineAudioContext || ctx.state !== 'running') param.value = v;
  else param.setTargetAtTime(v, ctx.currentTime, tau);
}

export function buildMaster(ctx) {
  const input = ctx.createGain();
  const reverb = ctx.createGain();
  const conv = ctx.createConvolver();
  conv.buffer = makeReverbIR(ctx.sampleRate, 2.9, 0.55, 7);
  const rhp = ctx.createBiquadFilter(); rhp.type = 'highpass'; rhp.frequency.value = 180;
  const rlp = ctx.createBiquadFilter(); rlp.type = 'lowpass'; rlp.frequency.value = 9500;
  const rret = ctx.createGain(); rret.gain.value = 0.85;
  reverb.connect(conv).connect(rhp).connect(rlp).connect(rret).connect(input);
  const vol = ctx.createGain();
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -2.5; limiter.knee.value = 1; limiter.ratio.value = 20;
  limiter.attack.value = 0.0015; limiter.release.value = 0.12;
  input.connect(vol).connect(limiter);
  const m = { input, reverb, vol, limiter, out: limiter };
  if (!(ctx instanceof OfflineAudioContext)) {
    const sp = ctx.createChannelSplitter(2);
    m.aL = ctx.createAnalyser(); m.aR = ctx.createAnalyser();
    m.aL.fftSize = m.aR.fftSize = 1024;
    limiter.connect(sp);
    sp.connect(m.aL, 0); sp.connect(m.aR, 1);
  }
  return m;
}

export class Strip {
  constructor(ctx, track, master) {
    this.ctx = ctx;
    this.id = track.id;
    this.kind = track.kind;
    this.input = ctx.createGain();
    this.rig = new Rig(ctx, track.rig);
    this.fader = ctx.createGain();
    this.pan = ctx.createStereoPanner();
    this.mute = ctx.createGain();
    this.send = ctx.createGain();
    this.input.connect(this.rig.input);
    this.rig.output.connect(this.fader).connect(this.pan).connect(this.mute).connect(master.input);
    this.mute.connect(this.send).connect(master.reverb);
    if (!(ctx instanceof OfflineAudioContext)) {
      this.analyser = ctx.createAnalyser();
      this.analyser.fftSize = 512;
      this.mute.connect(this.analyser);
    }
    this.inst = track.kind === 'inst' ? new InstPlayer(ctx, track.inst, this.input) : null;
    this.update(track, false);
  }
  update(track, muted) {
    const c = this.ctx;
    setP(c, this.fader.gain, track.vol);
    setP(c, this.pan.pan, track.pan);
    setP(c, this.mute.gain, muted ? 0 : 1, 0.006);
    setP(c, this.send.gain, track.send ?? 0);
    this.rig.update(track.rig);
    if (track.kind === 'inst') {
      if (!this.inst) this.inst = new InstPlayer(c, track.inst, this.input);
      else this.inst.setType(track.inst);
    }
  }
  peak() {
    if (!this.analyser) return 0;
    const a = this._b || (this._b = new Float32Array(this.analyser.fftSize));
    this.analyser.getFloatTimeDomainData(a);
    let p = 0;
    for (let i = 0; i < a.length; i++) { const v = a[i] < 0 ? -a[i] : a[i]; if (v > p) p = v; }
    return p;
  }
  dispose() {
    this.inst && this.inst.allOff();
    this.rig.dispose();
    try { this.input.disconnect(); this.mute.disconnect(); this.send.disconnect(); } catch {}
  }
}

function clickBuffer(ctx, f, accent) {
  const sr = ctx.sampleRate, len = Math.round(sr * 0.06);
  const b = new AudioBuffer({ length: len, numberOfChannels: 1, sampleRate: sr });
  const d = b.getChannelData(0);
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    d[i] = (Math.sin(2 * Math.PI * f * t) * 0.8 + Math.sin(2 * Math.PI * f * 2.01 * t) * 0.2) * Math.exp(-t / (accent ? 0.012 : 0.008)) * (accent ? 0.9 : 0.6);
  }
  return b;
}

// 1 区間ぶんの発音予約（リアルタイムと書き出しで共有）
export function scheduleSpan(env, b0, b1, t0, beat0, spb, fresh, loopEnd) {
  const { ctx, project: p, strips } = env;
  const time = (b) => t0 + (b - beat0) * spb;
  const eps = 1e-6;
  if (env.metro && env.click) {
    const bpb = Math.max(1, Math.round((p.sig[0] * 4) / p.sig[1]));
    for (let k = Math.ceil(b0 - eps); k < b1 - eps; k++) {
      if (k < 0) continue;
      const t = time(k);
      env.click(t, k % bpb === 0);
    }
  }
  for (const tr of p.tracks) {
    const strip = strips.get(tr.id);
    if (!strip) continue;
    if (tr.kind === 'inst') {
      for (const clip of tr.clips) {
        const cs = clip.start, ce = cs + clip.len;
        if (ce <= b0 || cs >= b1) continue;
        for (const n of clip.notes) {
          if (n.t < 0 || n.t >= clip.len) continue;
          const nb = cs + n.t;
          if (nb < b0 - eps || nb >= b1 - eps) continue;
          const db = Math.max(0.03, Math.min(n.d, clip.len - n.t, loopEnd - nb));
          const when = time(nb);
          strip.inst.play(n.p, n.v, when, db * spb);
          env.vis && env.vis(tr.inst, n.p, n.v, when, db * spb);
        }
      }
    } else if (tr.kind === 'audio') {
      for (const clip of tr.clips) {
        const a = env.audio.get(clip.audioId);
        if (!a || !a.buffer) continue;
        const cs = clip.start;
        const ce = cs + clip.dur / spb;
        let startB = null, off = clip.offset;
        if (cs >= b0 - eps && cs < b1 - eps) startB = cs;
        else if (fresh && cs < b0 && ce > b0 + eps) { startB = b0; off = clip.offset + (b0 - cs) * spb; }
        if (startB == null) continue;
        const endB = Math.min(ce, loopEnd);
        const len = (endB - startB) * spb;
        if (len <= 0.002) continue;
        const when = Math.max(time(startB), ctx.currentTime);
        const src = ctx.createBufferSource();
        src.buffer = a.buffer;
        const g = ctx.createGain();
        const gain = clip.gain ?? 1;
        const f = Math.min(0.004, len / 4);
        g.gain.setValueAtTime(0, when);
        g.gain.linearRampToValueAtTime(gain, when + f);
        g.gain.setValueAtTime(gain, when + len - f);
        g.gain.linearRampToValueAtTime(0, when + len);
        src.connect(g).connect(strip.input);
        src.start(when, Math.max(0, off), len);
        env.sources && env.sources.add(src);
        src.onended = () => { env.sources && env.sources.delete(src); try { g.disconnect(); } catch {} };
      }
    }
  }
}

function makeTimer(fn) {
  // 裏タブでも 25ms ごとに回す心臓（Worker）
  const code = 'let t=0;onmessage=e=>{clearInterval(t);if(e.data>0)t=setInterval(()=>postMessage(0),e.data)}';
  try {
    const w = new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
    w.onmessage = fn;
    return { start: () => w.postMessage(25), stop: () => w.postMessage(0) };
  } catch {
    let t = 0;
    return { start: () => { clearInterval(t); t = setInterval(fn, 25); }, stop: () => clearInterval(t) };
  }
}

export const engine = {
  ctx: null,
  master: null,
  strips: new Map(),
  buses: {},
  audio: new Map(),
  project: null,
  selTrack: null,
  T: { playing: false, recording: false, pos: 0, segs: [], schedT: 0, rec: null },
  vis: [],
  sources: new Set(),

  async init() {
    const lh = settings.get('latency');
    const opts = { latencyHint: lh === 'interactive' || lh === 'balanced' || lh === 'playback' ? lh : +lh || 'interactive' };
    const sr = settings.get('sampleRate');
    if (sr) opts.sampleRate = sr;
    let ctx;
    try { ctx = new AudioContext(opts); } catch { ctx = new AudioContext(); }
    this.ctx = ctx;
    await ctx.audioWorklet.addModule(WORKLET_URL);
    this.master = buildMaster(ctx);
    this.master.out.connect(ctx.destination);
    instBank.init(ctx.sampleRate);
    io.attach(ctx);
    // 録音タップ
    this.recorder = new AudioWorkletNode(ctx, 'aurum-recorder', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
    const silent = ctx.createGain(); silent.gain.value = 0;
    io.node.connect(this.recorder).connect(silent).connect(ctx.destination);
    this.recorder.port.onmessage = (e) => this._onRec(e.data);
    // モニター
    this.monGain = ctx.createGain();
    io.node.connect(this.monGain);
    this.monTarget = null;
    // メトロノーム
    this.metroGain = ctx.createGain();
    this.metroGain.gain.value = settings.get('metroVol');
    this.metroGain.connect(ctx.destination);
    this.clickHi = clickBuffer(ctx, 1760, true);
    this.clickLo = clickBuffer(ctx, 1320, false);
    // 何も選んでいないときに鳴らす既定の楽器バス
    const busRig = { piano: rigPreset('di'), guitar: rigPreset('di'), eguitar: rigPreset('glass'), bass: rigPreset('bassdeep') };
    for (const type of ['piano', 'guitar', 'eguitar', 'bass']) {
      const t = { id: 'bus_' + type, kind: 'inst', inst: type, vol: type === 'bass' ? 0.9 : 0.85, pan: 0, send: type === 'piano' ? 0.2 : type === 'bass' ? 0.02 : 0.12, rig: busRig[type] };
      this.buses[type] = new Strip(ctx, t, this.master);
    }
    this.timer = makeTimer(() => this._tick());
    if (settings.get('outputId') && ctx.setSinkId) ctx.setSinkId(settings.get('outputId')).catch(() => {});
    ctx.addEventListener('statechange', () => bus.emit('ctx-state', ctx.state));
    return ctx;
  },

  click(t, accent) {
    const s = this.ctx.createBufferSource();
    s.buffer = accent ? this.clickHi : this.clickLo;
    s.connect(this.metroGain);
    s.start(t);
    this.sources.add(s);
    s.onended = () => this.sources.delete(s);
  },

  // ── プロジェクトとの同期 ──
  sync() {
    const p = this.project;
    if (!this.ctx || !p) return;
    const ids = new Set(p.tracks.map((t) => t.id));
    for (const [id, s] of this.strips) if (!ids.has(id)) { s.dispose(); this.strips.delete(id); }
    const anySolo = p.tracks.some((t) => t.solo);
    for (const t of p.tracks) {
      let s = this.strips.get(t.id);
      if (!s || s.kind !== t.kind) {
        if (s) s.dispose();
        s = new Strip(this.ctx, t, this.master);
        this.strips.set(t.id, s);
      }
      s.update(t, t.mute || (anySolo && !t.solo));
    }
    setP(this.ctx, this.master.vol.gain, p.master?.vol ?? 1);
    this.updateMonitor();
  },
  syncTrack(t) {
    const s = this.strips.get(t.id);
    if (!s) return this.sync();
    const anySolo = this.project.tracks.some((x) => x.solo);
    s.update(t, t.mute || (anySolo && !t.solo));
  },
  updateMonitor() {
    const p = this.project;
    const on = settings.get('monitor') && io.ready;
    let target = null;
    if (on && p) {
      const t = p.tracks.find((x) => x.arm && x.kind === 'audio') || p.tracks.find((x) => x.id === this.selTrack && x.kind === 'audio');
      target = t ? t.id : null;
    }
    if (target === this.monTarget) return;
    try { this.monGain.disconnect(); } catch {}
    this.monTarget = target;
    if (target) this.monGain.connect(this.strips.get(target).input);
    bus.emit('monitor', target);
  },

  // ── 録音した音声 ──
  addAudio(id, buffer) {
    this.audio.set(id, { buffer, peaks: computePeaks(buffer) });
  },

  // ── 再生 ──
  spb() { return 60 / this.project.bpm; },
  audibleTime() {
    const ctx = this.ctx;
    if (ctx.getOutputTimestamp) {
      const ts = ctx.getOutputTimestamp();
      if (ts.contextTime > 0 && ts.performanceTime > 0) {
        const t = ts.contextTime + (performance.now() - ts.performanceTime) / 1000;
        return Math.min(t, ctx.currentTime);
      }
    }
    return ctx.currentTime - (ctx.outputLatency || 0) - (ctx.baseLatency || 0);
  },
  beatAtCtx(t) {
    const segs = this.T.segs;
    let s = segs[0];
    for (const x of segs) if (x.t0 <= t) s = x;
    return s.beat0 + (t - s.t0) / s.spb;
  },
  beatNow() {
    const T = this.T;
    if (!T.playing || !T.segs.length) return T.pos;
    return this.beatAtCtx(this.audibleTime());
  },
  isCountIn() {
    return this.T.playing && this.T.segs.length && this.audibleTime() < this.T.segs[0].t0;
  },

  async ensureSamples() {
    const p = this.project;
    const list = [];
    const seen = new Set();
    for (const t of p.tracks) if (t.kind === 'inst') for (const c of t.clips) for (const n of c.notes) {
      const k = t.inst + n.p;
      if (!seen.has(k)) { seen.add(k); list.push([t.inst, n.p]); }
    }
    const missing = list.filter(([ty, m]) => !instBank.has(ty, m));
    if (missing.length) await instBank.ensureAll(missing);
  },

  async play({ countIn = false } = {}) {
    const T = this.T;
    if (T.playing) return;
    const ctx = this.ctx;
    if (ctx.state !== 'running') await ctx.resume();
    await this.ensureSamples();
    const p = this.project;
    const spb = 60 / p.bpm;
    let t0 = ctx.currentTime + 0.07;
    if (countIn) {
      const n = Math.max(1, Math.round((p.sig[0] * 4) / p.sig[1]));
      for (let i = 0; i < n; i++) this.click(t0 + i * spb, i === 0);
      t0 += n * spb;
    }
    const pos = T.pos;
    const end = !T.recording && p.loop.on && pos < p.loop.end ? p.loop.end : Infinity;
    T.segs = [{ t0, beat0: pos, end, fresh: true, spb }];
    T.schedT = t0;
    T.playing = true;
    this.timer.start();
    this._tick();
    bus.emit('transport');
  },

  _tick() {
    const T = this.T;
    if (!T.playing) return;
    const ctx = this.ctx;
    const until = ctx.currentTime + LOOKAHEAD;
    const env = {
      ctx, project: this.project, strips: this.strips, audio: this.audio, sources: this.sources,
      metro: settings.get('metro'), click: (t, a) => this.click(t, a),
      vis: (type, m, v, when, dur) => { this.vis.push({ t: when, m, v, on: true, type }, { t: when + dur, m, on: false, type }); },
    };
    let guard = 0;
    while (T.schedT < until && guard++ < 8) {
      const seg = T.segs[T.segs.length - 1];
      const spb = seg.spb;
      const bFrom = seg.beat0 + (T.schedT - seg.t0) / spb;
      let bTo = seg.beat0 + (until - seg.t0) / spb;
      let wrap = false;
      if (bTo >= seg.end) { bTo = seg.end; wrap = true; }
      if (bTo > bFrom) scheduleSpan(env, bFrom, bTo, seg.t0, seg.beat0, spb, seg.fresh, seg.end);
      seg.fresh = false;
      if (wrap) {
        const p = this.project;
        const tEnd = seg.t0 + (seg.end - seg.beat0) * spb;
        T.segs.push({ t0: tEnd, beat0: p.loop.start, end: p.loop.end, fresh: true, spb });
        if (T.segs.length > 6) T.segs.splice(0, T.segs.length - 6);
        T.schedT = tEnd;
        bus.emit('loop-wrap');
      } else T.schedT = until;
    }
  },

  // 再生中にテンポ・ループが変わったとき、いまの地点から計算し直す
  reanchor() {
    const T = this.T;
    if (!T.playing) return;
    const p = this.project;
    const seg = T.segs[T.segs.length - 1];
    const b = seg.beat0 + (T.schedT - seg.t0) / seg.spb;
    const end = !T.recording && p.loop.on && b < p.loop.end ? p.loop.end : Infinity;
    T.segs.push({ t0: T.schedT, beat0: b, end, fresh: false, spb: 60 / p.bpm });
  },

  stop() {
    const T = this.T;
    if (T.recording) this._finishRecording();
    if (T.playing) {
      T.pos = Math.max(0, this.beatNow());
      T.playing = false;
      this.timer.stop();
      for (const s of this.sources) try { s.stop(); } catch {}
      this.sources.clear();
      for (const s of this.strips.values()) s.inst && s.inst.allOff();
      this.vis.length = 0;
      bus.emit('vis-reset');
    } else {
      const p = this.project;
      T.pos = p.loop.on && T.pos > p.loop.start ? p.loop.start : 0;
    }
    bus.emit('transport');
  },

  toggle() { this.T.playing ? this.stop() : this.play(); },

  setPos(b) {
    const T = this.T;
    b = Math.max(0, b);
    if (T.playing && !T.recording) {
      for (const s of this.sources) try { s.stop(); } catch {}
      this.sources.clear();
      for (const s of this.strips.values()) s.inst && s.inst.allOff();
      const p = this.project;
      const t0 = this.ctx.currentTime + 0.03;
      T.segs = [{ t0, beat0: b, end: p.loop.on && b < p.loop.end ? p.loop.end : Infinity, fresh: true, spb: 60 / p.bpm }];
      T.schedT = t0;
      this.vis.length = 0;
      bus.emit('vis-reset');
      this._tick();
    } else T.pos = b;
    bus.emit('transport');
  },

  // ── 録音 ──
  async record(armHint) {
    const T = this.T;
    if (T.recording) { this.stop(); return; }
    const p = this.project;
    let audioT = p.tracks.filter((t) => t.arm && t.kind === 'audio');
    let instT = p.tracks.filter((t) => t.arm && t.kind === 'inst');
    if (!audioT.length && !instT.length) {
      bus.emit('need-arm');
      return false;
    }
    if (audioT.length && !io.ready) {
      try { await io.open(); this.updateMonitor(); }
      catch (e) { bus.emit('io-error', e); audioT = []; if (!instT.length) return false; }
    }
    T.recording = true;
    T.rec = { audio: audioT.slice(0, 1).map((t) => t.id), inst: instT.map((t) => t.id), chunks: [], notes: [], open: new Map(), startBeat: 0, t0: 0, stereo: settings.get('inputCh') === 'ST', livePeaks: [], liveFrames: 0 };
    if (T.playing) {
      const seg = T.segs[T.segs.length - 1];
      seg.end = Infinity;
      T.rec.t0 = this.ctx.currentTime;
      T.rec.startBeat = this.beatAtCtx(T.rec.t0);
    } else {
      await this.play({ countIn: settings.get('countIn') });
      T.rec.t0 = T.segs[0].t0;
      T.rec.startBeat = T.segs[0].beat0;
    }
    if (T.rec.audio.length) this.recorder.port.postMessage('start');
    bus.emit('transport');
    return true;
  },

  latencyComp() {
    const c = this.ctx;
    return (c.baseLatency || 0) + (c.outputLatency || 0) + (io.info.latency || 0) + settings.get('recOffsetMs') / 1000;
  },

  _onRec(m) {
    const R = this.T.rec;
    if (m.type === 'data' && R) {
      R.chunks.push(m);
      // ライブ波形用の簡易ピーク
      const ch = m.ch[0];
      const step = 512;
      for (let i = 0; i < ch.length; i += step) {
        let mx = 0;
        for (let j = i; j < i + step && j < ch.length; j++) { const v = Math.abs(ch[j]); if (v > mx) mx = v; }
        R.livePeaks.push(mx);
      }
      R.liveFrames += ch.length;
      bus.emit('rec-progress');
    } else if (m.type === 'done' && this._recDone) {
      const f = this._recDone; this._recDone = null; f();
    }
  },

  _finishRecording() {
    const T = this.T, R = T.rec;
    if (!R) return;
    T.recording = false;
    const endBeat = this.beatNow();
    for (const o of R.open.values()) R.notes.push({ ...o, d: Math.max(0.05, endBeat - o.b) });
    R.open.clear();
    const finalizeAudio = () => {
      if (!R.audio.length || !R.chunks.length) return null;
      const sr = this.ctx.sampleRate;
      const keepFrom = Math.round((R.t0 + this.latencyComp()) * sr);
      const chunks = R.chunks.sort((a, b) => a.frame - b.frame);
      const last = chunks[chunks.length - 1];
      const total = last.frame + last.ch[0].length - keepFrom;
      if (total < sr * 0.05) return null;
      const nch = R.stereo ? 2 : 1;
      const data = Array.from({ length: nch }, () => new Float32Array(total));
      for (const c of chunks) {
        for (let ch = 0; ch < nch; ch++) {
          const src = c.ch[ch] || c.ch[0];
          let s0 = 0, d0 = c.frame - keepFrom;
          if (d0 < 0) { s0 = -d0; d0 = 0; }
          if (s0 >= src.length) continue;
          data[ch].set(src.subarray(s0, Math.min(src.length, s0 + total - d0)), d0);
        }
      }
      return { trackId: R.audio[0], startBeat: R.startBeat, data, sr };
    };
    const result = { audio: null, notes: [], startBeat: R.startBeat, endBeat, instTracks: R.inst, notesRaw: R.notes };
    const done = () => {
      result.audio = finalizeAudio();
      T.rec = null;
      bus.emit('recorded', result);
      bus.emit('transport');
    };
    if (R.audio.length) {
      this._recDone = done;
      this.recorder.port.postMessage('stop');
      setTimeout(() => { if (this._recDone === done) { this._recDone = null; done(); } }, 600);
    } else done();
  },

  // ── 生演奏（コードパッド・鍵盤・MIDI） ──
  liveStrip(type) {
    const p = this.project;
    if (p) {
      const cand = p.tracks.filter((t) => t.kind === 'inst' && t.inst === type);
      const t = cand.find((x) => x.arm) || cand.find((x) => x.id === this.selTrack) || cand[0];
      if (t && this.strips.get(t.id)) return this.strips.get(t.id);
    }
    return this.buses[type];
  },
  noteOn(type, m, vel = 0.8) {
    if (this.ctx.state !== 'running') this.ctx.resume();
    const s = this.liveStrip(type);
    s.inst.noteOn(m, vel);
    this.vis.push({ t: 0, m, v: vel, on: true, type, live: true });
    this._capture(type, m, vel, true);
  },
  noteOff(type, m) {
    const s = this.liveStrip(type);
    s.inst.noteOff(m);
    this.vis.push({ t: 0, m, on: false, type, live: true });
    this._capture(type, m, 0, false);
  },
  // 長さを決めて鳴らす（ストローク・進行の自動演奏）
  trigger(type, m, vel, when, dur) {
    if (this.ctx.state !== 'running') this.ctx.resume();
    const s = this.liveStrip(type);
    const t = Math.max(when, this.ctx.currentTime);
    const v = s.inst.play(m, vel, t, dur);
    if (!v) instBank.ensure(type, m, true);
    this.vis.push({ t, m, v: vel, on: true, type }, { t: t + dur, m, on: false, type });
    if (this.T.recording) {
      const lat = (this.ctx.baseLatency || 0) + (this.ctx.outputLatency || 0);
      const b = this.beatAtCtx(t - lat);
      this.T.rec.notes.push({ p: m, v: vel, b, d: dur / this.spb(), inst: type });
    }
    return v;
  },
  sustain(type, on) { this.liveStrip(type).inst.setSustain(on); },
  // 押している間だけ鳴らす和音（gap 秒ずつずらすとストローク）。戻り値の release() で離す
  hold(type, notes, vel = 0.8, gap = 0) {
    if (this.ctx.state !== 'running') this.ctx.resume();
    const s = this.liveStrip(type);
    const t0 = this.ctx.currentTime + 0.005;
    const voices = [];
    notes.forEach((m, i) => {
      const t = t0 + i * gap;
      const v = s.inst.play(m, vel * (1 - i * 0.025 * (gap > 0 ? 1 : 0)), t, null);
      if (!v) instBank.ensure(type, m, true);
      voices.push([m, v, t]);
      this.vis.push({ t, m, v: vel, on: true, type });
      if (this.T.recording && this.T.rec) {
        const lat = (this.ctx.baseLatency || 0) + (this.ctx.outputLatency || 0);
        this.T.rec.open.set(type + ':' + m, { p: m, v: vel, b: this.beatAtCtx(t - lat), inst: type });
      }
    });
    let done = false;
    return {
      release: (tau = 0.09) => {
        if (done) return; done = true;
        const now = this.ctx.currentTime;
        for (const [m, v, t] of voices) {
          if (v) v.release(Math.max(now, t + 0.03), type === 'piano' ? undefined : tau);
          this.vis.push({ t: 0, m, on: false, type, live: true });
          this._capture(type, m, 0, false);
        }
      },
    };
  },
  allNotesOff() {
    for (const s of this.strips.values()) s.inst && s.inst.allOff();
    for (const s of Object.values(this.buses)) s.inst.allOff();
  },
  _capture(type, m, vel, on) {
    const T = this.T;
    if (!T.recording || !T.rec) return;
    const b = this.beatNow();
    const k = type + ':' + m;
    if (on) T.rec.open.set(k, { p: m, v: vel, b, inst: type });
    else {
      const o = T.rec.open.get(k);
      if (o) { T.rec.open.delete(k); T.rec.notes.push({ ...o, d: Math.max(0.05, b - o.b) }); }
    }
  },

  // 見た目用：鳴った音を、実際に聞こえる時刻に取り出す
  pollVis(cb) {
    if (!this.vis.length) return;
    const now = this.audibleTime();
    const keep = [];
    for (const e of this.vis) {
      if (e.live || e.t <= now) cb(e); else keep.push(e);
    }
    this.vis = keep;
  },

  masterPeaks() {
    const m = this.master;
    if (!m || !m.aL) return [[0, 0], [0, 0]];
    const a = this._mb || (this._mb = new Float32Array(1024));
    const pk = (an) => {
      an.getFloatTimeDomainData(a);
      let p = 0, s = 0;
      for (let i = 0; i < a.length; i++) { const v = Math.abs(a[i]); if (v > p) p = v; s += a[i] * a[i]; }
      return [p, Math.sqrt(s / a.length)];
    };
    return [pk(m.aL), pk(m.aR)];
  },
};

export function computePeaks(buffer, step = 256) {
  const n = Math.ceil(buffer.length / step);
  const out = new Float32Array(n * 2);
  const chs = [];
  for (let c = 0; c < buffer.numberOfChannels; c++) chs.push(buffer.getChannelData(c));
  for (let i = 0; i < n; i++) {
    let mn = 0, mx = 0;
    const a = i * step, b = Math.min(buffer.length, a + step);
    for (const d of chs) for (let j = a; j < b; j++) { const v = d[j]; if (v < mn) mn = v; if (v > mx) mx = v; }
    out[i * 2] = mn; out[i * 2 + 1] = mx;
  }
  return { step, data: out };
}

// 書き出し（オフライン描画）
export async function renderOffline(p, fromBeat, toBeat, tail = 2.5) {
  const sr = engine.ctx ? engine.ctx.sampleRate : 48000;
  const spb = 60 / p.bpm;
  const dur = (toBeat - fromBeat) * spb + tail;
  const oc = new OfflineAudioContext(2, Math.ceil(dur * sr), sr);
  await oc.audioWorklet.addModule(WORKLET_URL);
  const master = buildMaster(oc);
  master.out.connect(oc.destination);
  master.vol.gain.value = p.master?.vol ?? 1;
  const strips = new Map();
  const anySolo = p.tracks.some((t) => t.solo);
  for (const t of p.tracks) {
    const s = new Strip(oc, t, master);
    s.update(t, t.mute || (anySolo && !t.solo));
    strips.set(t.id, s);
  }
  scheduleSpan({ ctx: oc, project: p, strips, audio: engine.audio, sources: null, metro: false }, fromBeat, toBeat, 0, fromBeat, spb, true, Infinity);
  return oc.startRendering();
}

export { emptyRig, uid, clamp };
