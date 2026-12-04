// エフェクター（ペダル）・アンプ・キャビネット・それらをつなぐ「リグ」
import { uid, dbToGain, clamp } from '../util.js';
import { curve, makeCabIR, makeReverbIR, CAB_MODELS } from './dsp.js';
export { CAB_MODELS };

// 表示単位のつまみ定義：[id, ラベル, min, max, 既定, 単位, カーブ]
export const PEDAL_TYPES = {
  gate: { name: 'NOISE GATE', jp: 'ノイズゲート', finish: 'graphite', knobs: [['thresh', 'THRESH', -90, -20, -64, 'dB'], ['release', 'RELEASE', 10, 500, 90, 'ms', 'log']] },
  comp: { name: 'COMPRESSOR', jp: 'コンプレッサー', finish: 'azure', knobs: [['sustain', 'SUSTAIN', 0, 10, 5], ['attack', 'ATTACK', 0, 10, 4], ['level', 'LEVEL', 0, 10, 5]] },
  boost: { name: 'CLEAN BOOST', jp: 'ブースター', finish: 'silver', knobs: [['gain', 'GAIN', 0, 10, 4], ['bright', 'BRIGHT', 0, 10, 5]] },
  od: { name: 'OVERDRIVE', jp: 'オーバードライブ', finish: 'jade', knobs: [['drive', 'DRIVE', 0, 10, 4], ['tone', 'TONE', 0, 10, 5], ['level', 'LEVEL', 0, 10, 5]] },
  dist: { name: 'DISTORTION', jp: 'ディストーション', finish: 'amber', knobs: [['dist', 'DIST', 0, 10, 6], ['tone', 'TONE', 0, 10, 5], ['level', 'LEVEL', 0, 10, 5]] },
  fuzz: { name: 'FUZZ', jp: 'ファズ', finish: 'violet', knobs: [['fuzz', 'FUZZ', 0, 10, 7], ['tone', 'TONE', 0, 10, 5], ['vol', 'VOLUME', 0, 10, 5]] },
  wah: { name: 'AUTO WAH', jp: 'オートワウ', finish: 'rose', knobs: [['sens', 'SENS', 0, 10, 6], ['range', 'RANGE', 0, 10, 6], ['reso', 'RESO', 0, 10, 5], ['mix', 'MIX', 0, 10, 10]] },
  chorus: { name: 'CHORUS', jp: 'コーラス', finish: 'sky', knobs: [['rate', 'RATE', 0, 10, 3], ['depth', 'DEPTH', 0, 10, 5], ['mix', 'MIX', 0, 10, 5]] },
  phaser: { name: 'PHASER', jp: 'フェイザー', finish: 'tangerine', knobs: [['rate', 'RATE', 0, 10, 3], ['depth', 'DEPTH', 0, 10, 6], ['fb', 'FEEDBACK', 0, 10, 4]] },
  flanger: { name: 'FLANGER', jp: 'フランジャー', finish: 'steel', knobs: [['rate', 'RATE', 0, 10, 2], ['depth', 'DEPTH', 0, 10, 6], ['fb', 'FEEDBACK', 0, 10, 5], ['mix', 'MIX', 0, 10, 6]] },
  trem: { name: 'TREMOLO', jp: 'トレモロ', finish: 'cream', knobs: [['rate', 'RATE', 0, 10, 5], ['depth', 'DEPTH', 0, 10, 6], ['shape', 'SHAPE', 0, 10, 2]] },
  delay: { name: 'DELAY', jp: 'ディレイ', finish: 'bronze', knobs: [['time', 'TIME', 40, 1200, 380, 'ms', 'log'], ['fb', 'REPEAT', 0, 10, 4], ['tone', 'TONE', 0, 10, 5], ['mix', 'MIX', 0, 10, 4]] },
  reverb: { name: 'REVERB', jp: 'リバーブ', finish: 'midnight', knobs: [['decay', 'DECAY', 0.3, 10, 2.8, 's', 'log'], ['pre', 'PRE', 0, 120, 18, 'ms'], ['tone', 'TONE', 0, 10, 5], ['mix', 'MIX', 0, 10, 4]] },
  eq: { name: 'GRAPHIC EQ', jp: 'イコライザー', finish: 'pearl', knobs: [['b1', '100', -12, 12, 0, 'dB'], ['b2', '400', -12, 12, 0, 'dB'], ['b3', '1k', -12, 12, 0, 'dB'], ['b4', '2.5k', -12, 12, 0, 'dB'], ['b5', '6.4k', -12, 12, 0, 'dB'], ['level', 'LEVEL', -12, 12, 0, 'dB']] },
};
export const PEDAL_ORDER = ['gate', 'comp', 'wah', 'boost', 'od', 'dist', 'fuzz', 'eq', 'chorus', 'phaser', 'flanger', 'trem', 'delay', 'reverb'];

export function pedalDefaults(type) {
  const o = {};
  for (const k of PEDAL_TYPES[type].knobs) o[k[0]] = k[4];
  return o;
}

function setter(ctx) {
  const live = !(ctx instanceof OfflineAudioContext);
  return (param, v, tau = 0.015) => {
    if (!live || ctx.state !== 'running') { param.value = v; return; }
    param.setTargetAtTime(v, ctx.currentTime, tau);
  };
}
const bq = (ctx, type, f, Q = 0.707, g = 0) => {
  const n = ctx.createBiquadFilter();
  n.type = type; n.frequency.value = f; n.Q.value = Q; n.gain.value = g;
  return n;
};
const shaper = (ctx, kind) => {
  const s = ctx.createWaveShaper();
  s.curve = curve(kind);
  s.oversample = '4x';
  return s;
};

const BUILD = {
  gate(ctx) {
    const n = new AudioWorkletNode(ctx, 'aurum-gate', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] });
    return { input: n, output: n, update(p) { n.parameters.get('threshold').value = p.thresh; n.parameters.get('release').value = p.release / 1000; } };
  },
  comp(ctx) {
    const S = setter(ctx);
    const c = ctx.createDynamicsCompressor();
    c.knee.value = 8; c.release.value = 0.2;
    const g = ctx.createGain();
    c.connect(g);
    return {
      input: c, output: g,
      update(p) {
        S(c.threshold, -6 - p.sustain * 4.2);
        S(c.ratio, 2 + p.sustain * 1.2);
        c.attack.value = 0.001 + Math.pow(p.attack / 10, 2) * 0.08;
        // DynamicsCompressor は自動でメイクアップを足すので、ここでは控えめに（既定で +3dB 前後）
        S(g.gain, dbToGain((p.level - 5) * 2.4 - 1 - p.sustain * 0.45));
      },
    };
  },
  boost(ctx) {
    const S = setter(ctx);
    const g = ctx.createGain();
    const hs = bq(ctx, 'highshelf', 2500, 0.7, 0);
    g.connect(hs);
    return { input: g, output: hs, update(p) { S(g.gain, dbToGain(p.gain * 2)); S(hs.gain, (p.bright - 5) * 1.3); } };
  },
  od(ctx) {
    const S = setter(ctx);
    const inp = ctx.createGain();
    const hp = bq(ctx, 'highpass', 650, 0.5);
    const pre = ctx.createGain();
    const sh = shaper(ctx, 'diode');
    const mid = bq(ctx, 'peaking', 900, 0.8, 2.5);
    const lp = bq(ctx, 'lowpass', 4000, 0.6);
    const clean = ctx.createGain(); clean.gain.value = 0.18;
    const cleanLp = bq(ctx, 'lowpass', 2500, 0.6);
    const out = ctx.createGain();
    inp.connect(hp).connect(pre).connect(sh).connect(mid).connect(lp).connect(out);
    inp.connect(cleanLp).connect(clean).connect(lp);
    return {
      input: inp, output: out,
      update(p) {
        S(pre.gain, dbToGain(6 + p.drive * 3.6));
        S(lp.frequency, Math.min(16000, 700 * Math.pow(2, p.tone * 0.48)));
        S(out.gain, dbToGain(-20 + p.level * 2.6));
      },
    };
  },
  dist(ctx) {
    const S = setter(ctx);
    const inp = ctx.createGain();
    const hp = bq(ctx, 'highpass', 120, 0.7);
    const aa = bq(ctx, 'lowpass', 7500, 0.6);
    const pre = ctx.createGain();
    const sh = shaper(ctx, 'hard');
    const scoop = bq(ctx, 'peaking', 650, 0.9, -5);
    const lp = bq(ctx, 'lowpass', 5000, 0.6);
    const out = ctx.createGain();
    inp.connect(hp).connect(aa).connect(pre).connect(sh).connect(scoop).connect(lp).connect(out);
    return {
      input: inp, output: out,
      update(p) {
        S(pre.gain, dbToGain(14 + p.dist * 4.6));
        S(lp.frequency, Math.min(17000, 1200 * Math.pow(2, p.tone * 0.42)));
        S(out.gain, dbToGain(-24 + p.level * 2.6));
      },
    };
  },
  fuzz(ctx) {
    const S = setter(ctx);
    const inp = ctx.createGain();
    const hp = bq(ctx, 'highpass', 60, 0.7);
    const pre = ctx.createGain();
    const sh = shaper(ctx, 'fuzz');
    const lpP = bq(ctx, 'lowpass', 900, 0.6), hpP = bq(ctx, 'highpass', 1300, 0.6);
    const lpG = ctx.createGain(), hpG = ctx.createGain();
    const out = ctx.createGain();
    inp.connect(hp).connect(pre).connect(sh);
    sh.connect(lpP).connect(lpG).connect(out);
    sh.connect(hpP).connect(hpG).connect(out);
    return {
      input: inp, output: out,
      update(p) {
        S(pre.gain, dbToGain(18 + p.fuzz * 4));
        const t = p.tone / 10;
        S(lpG.gain, 1 - t); S(hpG.gain, t * 1.2);
        S(out.gain, dbToGain(-22 + p.vol * 2.6));
      },
    };
  },
  wah(ctx) {
    const n = new AudioWorkletNode(ctx, 'aurum-autowah', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] });
    return {
      input: n, output: n,
      update(p) {
        n.parameters.get('sens').value = p.sens / 10;
        n.parameters.get('range').value = p.range / 10;
        n.parameters.get('reso').value = p.reso / 10;
        n.parameters.get('mix').value = p.mix / 10;
      },
    };
  },
  chorus(ctx) {
    const S = setter(ctx);
    const inp = ctx.createGain(), out = ctx.createGain();
    const dry = ctx.createGain(), wet = ctx.createGain();
    const dl = ctx.createDelay(0.1), dr = ctx.createDelay(0.1);
    dl.delayTime.value = 0.012; dr.delayTime.value = 0.0155;
    const lfo = ctx.createOscillator(); lfo.type = 'sine';
    const gl = ctx.createGain(), gr = ctx.createGain();
    lfo.connect(gl).connect(dl.delayTime);
    lfo.connect(gr).connect(dr.delayTime);
    lfo.start();
    const mg = ctx.createChannelMerger(2);
    inp.connect(dl).connect(mg, 0, 0);
    inp.connect(dr).connect(mg, 0, 1);
    mg.connect(wet).connect(out);
    inp.connect(dry).connect(out);
    return {
      input: inp, output: out,
      update(p) {
        S(lfo.frequency, 0.08 * Math.pow(2, p.rate * 0.62));
        const d = 0.0004 + p.depth * 0.00042;
        S(gl.gain, d); S(gr.gain, -d);
        S(wet.gain, p.mix / 10); S(dry.gain, 1 - p.mix * 0.035);
      },
      dispose() { try { lfo.stop(); } catch {} },
    };
  },
  phaser(ctx) {
    const S = setter(ctx);
    const inp = ctx.createGain(), out = ctx.createGain();
    const lfo = ctx.createOscillator();
    const lg = ctx.createGain();
    lfo.connect(lg);
    lfo.start();
    const stages = [];
    for (let i = 0; i < 6; i++) {
      const f = bq(ctx, 'allpass', 900, 0.55);
      lg.connect(f.frequency);
      stages.push(f);
    }
    const sum = ctx.createGain();
    const fb = ctx.createGain(), fbd = ctx.createDelay(0.01);
    fbd.delayTime.value = 0.0003;
    inp.connect(sum);
    let node = sum;
    for (const s of stages) { node.connect(s); node = s; }
    node.connect(fb).connect(fbd).connect(sum);
    const wet = ctx.createGain(); wet.gain.value = 0.7;
    const dry = ctx.createGain(); dry.gain.value = 0.7;
    node.connect(wet).connect(out);
    inp.connect(dry).connect(out);
    return {
      input: inp, output: out,
      update(p) {
        S(lfo.frequency, 0.05 * Math.pow(2, p.rate * 0.75));
        S(lg.gain, 120 + p.depth * 75);
        S(fb.gain, p.fb * 0.075);
      },
      dispose() { try { lfo.stop(); } catch {} },
    };
  },
  flanger(ctx) {
    const S = setter(ctx);
    const inp = ctx.createGain(), out = ctx.createGain();
    const d = ctx.createDelay(0.05);
    d.delayTime.value = 0.0035;
    const lfo = ctx.createOscillator(); lfo.type = 'triangle';
    const lg = ctx.createGain();
    lfo.connect(lg).connect(d.delayTime);
    lfo.start();
    const fb = ctx.createGain();
    const wet = ctx.createGain(), dry = ctx.createGain();
    inp.connect(d);
    d.connect(fb).connect(d);
    d.connect(wet).connect(out);
    inp.connect(dry).connect(out);
    return {
      input: inp, output: out,
      update(p) {
        S(lfo.frequency, 0.03 * Math.pow(2, p.rate * 0.7));
        S(lg.gain, 0.0002 + p.depth * 0.00028);
        S(fb.gain, p.fb * 0.085);
        S(wet.gain, p.mix / 10 * 0.9); S(dry.gain, 1 - p.mix * 0.03);
      },
      dispose() { try { lfo.stop(); } catch {} },
    };
  },
  trem(ctx) {
    const S = setter(ctx);
    const vca = ctx.createGain();
    const lfo = ctx.createOscillator();
    const smooth = bq(ctx, 'lowpass', 45, 0.5);
    const lg = ctx.createGain();
    lfo.connect(smooth).connect(lg).connect(vca.gain);
    lfo.start();
    let shape = '';
    return {
      input: vca, output: vca,
      update(p) {
        S(lfo.frequency, 0.6 * Math.pow(2, p.rate * 0.45));
        const d = p.depth / 10;
        S(vca.gain, 1 - d / 2); S(lg.gain, d / 2);
        const sh = p.shape < 3.5 ? 'sine' : p.shape < 6.5 ? 'triangle' : 'square';
        if (sh !== shape) { shape = sh; lfo.type = sh; }
        smooth.frequency.value = sh === 'square' ? 30 : 200;
      },
      dispose() { try { lfo.stop(); } catch {} },
    };
  },
  delay(ctx) {
    const S = setter(ctx);
    const inp = ctx.createGain(), out = ctx.createGain();
    const dL = ctx.createDelay(2.5), dR = ctx.createDelay(2.5);
    const lpL = bq(ctx, 'lowpass', 4000, 0.5), lpR = bq(ctx, 'lowpass', 4000, 0.5);
    const hpL = bq(ctx, 'highpass', 120, 0.5);
    const fbL = ctx.createGain(), fbR = ctx.createGain();
    const mg = ctx.createChannelMerger(2);
    const wet = ctx.createGain(), dry = ctx.createGain();
    inp.connect(hpL).connect(dL);
    dL.connect(lpL).connect(fbL).connect(dR);
    dR.connect(lpR).connect(fbR).connect(dL);
    dL.connect(mg, 0, 0);
    dR.connect(mg, 0, 1);
    mg.connect(wet).connect(out);
    inp.connect(dry).connect(out);
    return {
      input: inp, output: out,
      update(p) {
        const t = clamp(p.time / 1000, 0.02, 2.4);
        S(dL.delayTime, t, 0.06); S(dR.delayTime, t, 0.06);
        const f = 1200 * Math.pow(10, p.tone / 10);
        S(lpL.frequency, f); S(lpR.frequency, f);
        S(fbL.gain, p.fb * 0.085); S(fbR.gain, p.fb * 0.085);
        S(wet.gain, p.mix * 0.08); S(dry.gain, 1);
      },
    };
  },
  reverb(ctx) {
    const S = setter(ctx);
    const inp = ctx.createGain(), out = ctx.createGain();
    const pre = ctx.createDelay(0.2);
    const conv = ctx.createConvolver();
    const hp = bq(ctx, 'highpass', 160, 0.6);
    const wet = ctx.createGain(), dry = ctx.createGain();
    inp.connect(pre).connect(conv).connect(hp).connect(wet).connect(out);
    inp.connect(dry).connect(out);
    let key = '', timer = 0;
    const live = !(ctx instanceof OfflineAudioContext);
    const setIR = (d, t) => { conv.buffer = makeReverbIR(ctx.sampleRate, d, t / 10, 3); };
    return {
      input: inp, output: out,
      update(p) {
        S(pre.delayTime, p.pre / 1000, 0.03);
        S(wet.gain, p.mix * 0.1); S(dry.gain, 1 - p.mix * 0.03);
        const k = p.decay.toFixed(2) + '|' + p.tone;
        if (k !== key) {
          const first = !key;
          key = k;
          clearTimeout(timer);
          if (first || !live) setIR(p.decay, p.tone);
          else timer = setTimeout(() => setIR(p.decay, p.tone), 140);
        }
      },
    };
  },
  eq(ctx) {
    const S = setter(ctx);
    const fs = [100, 400, 1000, 2500, 6400];
    const bands = fs.map((f) => bq(ctx, 'peaking', f, 1.1, 0));
    const g = ctx.createGain();
    bands.reduce((a, b) => a.connect(b)).connect(g);
    return {
      input: bands[0], output: g,
      update(p) {
        bands.forEach((b, i) => S(b.gain, p['b' + (i + 1)]));
        S(g.gain, dbToGain(p.level));
      },
    };
  },
};

class Pedal {
  constructor(ctx, st) {
    this.ctx = ctx;
    this.id = st.id;
    this.type = st.type;
    this.input = ctx.createGain();
    this.output = ctx.createGain();
    this.dry = ctx.createGain();
    this.wet = ctx.createGain();
    this.fx = BUILD[st.type](ctx);
    this.input.connect(this.dry).connect(this.output);
    this.input.connect(this.fx.input);
    this.fx.output.connect(this.wet).connect(this.output);
    this.on = null;
    this.sig = '';
    this.apply(st);
  }
  apply(st) {
    if (st.on !== this.on) {
      const first = this.on === null;
      this.on = st.on;
      if (first || this.ctx instanceof OfflineAudioContext) { this.dry.gain.value = st.on ? 0 : 1; this.wet.gain.value = st.on ? 1 : 0; }
      else {
        const t = this.ctx.currentTime;
        this.dry.gain.setTargetAtTime(st.on ? 0 : 1, t, 0.008);
        this.wet.gain.setTargetAtTime(st.on ? 1 : 0, t, 0.008);
      }
    }
    const p = { ...pedalDefaults(this.type), ...st.params };
    const sig = JSON.stringify(p);
    if (sig !== this.sig) { this.sig = sig; this.fx.update(p); }
  }
  dispose() {
    try { this.input.disconnect(); this.output.disconnect(); this.fx.output.disconnect(); } catch {}
    this.fx.dispose && this.fx.dispose();
  }
}

// ── アンプ ──
export const AMP_MODELS = {
  clean: { name: 'CRYSTAL CLEAN', jp: 'クリスタル・クリーン', gain: [-2, 20], stages: ['tube'], hp: 70, inter: 11000, mid: [750, 0.7], bassF: 120, trebleF: 2800, out: -8, glow: '#8fe3ff' },
  crunch: { name: 'VELVET CRUNCH', jp: 'ベルベット・クランチ', gain: [8, 34], stages: ['tube', 'tube'], hp: 95, inter: 7200, mid: [820, 0.8], bassF: 120, trebleF: 2600, out: -18, glow: '#ffb05f' },
  lead: { name: 'OBSIDIAN LEAD', jp: 'オブシディアン・リード', gain: [16, 52], stages: ['tube', 'hard', 'tube'], hp: 150, inter: 6200, mid: [680, 0.9], bassF: 110, trebleF: 2500, out: -19, glow: '#ff6a4d' },
  bass: { name: 'ABYSS BASS', jp: 'アビス・ベース', gain: [-2, 26], stages: ['tube'], hp: 28, inter: 6000, mid: [480, 0.7], bassF: 70, trebleF: 2400, out: -16, glow: '#b48cff' },
};
export const AMP_KNOBS = [['gain', 'GAIN'], ['bass', 'BASS'], ['mid', 'MIDDLE'], ['treble', 'TREBLE'], ['presence', 'PRESENCE'], ['master', 'MASTER']];

class Amp {
  constructor(ctx) {
    this.ctx = ctx;
    this.S = setter(ctx);
    this.input = ctx.createGain();
    this.bright = bq(ctx, 'highshelf', 1700, 0.7, 0);
    this.hp = bq(ctx, 'highpass', 80, 0.7);
    this.stages = [0, 1, 2].map(() => {
      const g = ctx.createGain();
      const sh = ctx.createWaveShaper(); sh.oversample = '4x';
      const lp = bq(ctx, 'lowpass', 9000, 0.6);
      const hp = bq(ctx, 'highpass', 30, 0.6);
      g.connect(sh).connect(lp).connect(hp);
      return { g, sh, lp, hp };
    });
    this.bass = bq(ctx, 'lowshelf', 120, 0.7, 0);
    this.mid = bq(ctx, 'peaking', 750, 0.8, 0);
    this.treble = bq(ctx, 'highshelf', 2800, 0.7, 0);
    this.presence = bq(ctx, 'highshelf', 5200, 0.7, 0);
    this.powerIn = ctx.createGain(); this.powerIn.gain.value = 0.75;
    this.power = shaper(ctx, 'power');
    this.output = ctx.createGain();
    this.input.connect(this.bright).connect(this.hp).connect(this.stages[0].g);
    this.stages[0].hp.connect(this.stages[1].g);
    this.stages[1].hp.connect(this.stages[2].g);
    this.stages[2].hp.connect(this.bass).connect(this.mid).connect(this.treble).connect(this.presence).connect(this.powerIn).connect(this.power).connect(this.output);
    this.model = '';
    this.sig = '';
  }
  apply(st) {
    const sig = JSON.stringify(st);
    if (sig === this.sig) return;
    this.sig = sig;
    const M = AMP_MODELS[st.model] || AMP_MODELS.clean;
    const p = { gain: 5, bass: 5, mid: 5, treble: 5, presence: 5, master: 5, ...st.params };
    const S = this.S;
    if (st.model !== this.model) {
      this.model = st.model;
      this.stages.forEach((s, i) => {
        const kind = M.stages[i];
        s.sh.curve = kind ? curve(kind) : null;
        s.lp.frequency.value = kind ? M.inter : 20000;
        s.hp.frequency.value = kind && i > 0 ? 40 + i * 25 : 10;
      });
      this.hp.frequency.value = M.hp;
      this.bass.frequency.value = M.bassF;
      this.mid.frequency.value = M.mid[0];
      this.mid.Q.value = M.mid[1];
      this.treble.frequency.value = M.trebleF;
    }
    const n = M.stages.length;
    const G = M.gain[0] + (M.gain[1] - M.gain[0]) * (p.gain / 10);
    this.stages.forEach((s, i) => S(s.g.gain, i < n ? dbToGain(G / n + (i > 0 ? 3 : 0)) : 1));
    S(this.bright.gain, st.bright ? 5 : 0);
    S(this.bass.gain, (p.bass - 5) * 2.6);
    S(this.mid.gain, (p.mid - 5) * 2.6);
    S(this.treble.gain, (p.treble - 5) * 2.6);
    S(this.presence.gain, (p.presence - 5) * 1.8);
    S(this.output.gain, dbToGain(M.out + (p.master - 5) * 2.6));
  }
}

const CAB_CAL = 10;
class Cab {
  constructor(ctx) {
    this.ctx = ctx;
    this.input = ctx.createConvolver();
    this.input.normalize = true;
    this.output = ctx.createGain();
    this.input.connect(this.output);
    this.key = '';
  }
  apply(st) {
    const k = st.model + '|' + st.mic;
    if (k !== this.key) {
      this.key = k;
      this.input.buffer = makeCabIR(st.model, st.mic, this.ctx.sampleRate);
    }
    // normalize=true の縮み（実測で約 -10dB）を戻して、通しても音量がほぼ変わらないようにする
    this.output.gain.value = dbToGain((st.level ?? 2) + CAB_CAL);
  }
}

// ── リグ：ペダル列 → アンプ → キャビネット ──
export class Rig {
  constructor(ctx, state) {
    this.ctx = ctx;
    this.input = ctx.createGain();
    this.output = ctx.createGain();
    this.pedals = new Map();
    this.amp = null;
    this.cab = null;
    this.sig = null;
    this.taps = {};
    this.update(state || emptyRig());
  }
  update(st) {
    st = st || emptyRig();
    const sig = st.pedals.map((p) => p.id + ':' + p.type).join(',') + '|' + (st.amp?.on ? 1 : 0) + '|' + (st.cab?.on ? 1 : 0);
    if (sig !== this.sig) this.rebuild(st, sig);
    for (const p of st.pedals) this.pedals.get(p.id)?.apply(p);
    if (st.amp?.on) this.amp.apply(st.amp);
    if (st.cab?.on) this.cab.apply(st.cab);
  }
  rebuild(st, sig) {
    this.sig = sig;
    try { this.input.disconnect(); } catch {}
    for (const p of this.pedals.values()) try { p.output.disconnect(); } catch {}
    if (this.amp) try { this.amp.output.disconnect(); } catch {}
    if (this.cab) try { this.cab.output.disconnect(); } catch {}
    const keep = new Set(st.pedals.map((p) => p.id));
    for (const [id, p] of this.pedals) if (!keep.has(id)) { p.dispose(); this.pedals.delete(id); }
    for (const ps of st.pedals) if (!this.pedals.has(ps.id)) this.pedals.set(ps.id, new Pedal(this.ctx, ps));
    if (st.amp?.on && !this.amp) this.amp = new Amp(this.ctx);
    if (st.cab?.on && !this.cab) this.cab = new Cab(this.ctx);
    let node = this.input;
    for (const ps of st.pedals) { const p = this.pedals.get(ps.id); node.connect(p.input); node = p.output; }
    if (st.amp?.on) { node.connect(this.amp.input); node = this.amp.output; }
    if (st.cab?.on) { node.connect(this.cab.input); node = this.cab.output; }
    node.connect(this.output);
    if (this.taps.in) this.input.connect(this.taps.in);
  }
  analyser(which) {
    if (this.taps[which]) return this.taps[which];
    const a = this.ctx.createAnalyser();
    a.fftSize = 1024;
    (which === 'in' ? this.input : this.output).connect(a);
    this.taps[which] = a;
    return a;
  }
  dispose() {
    for (const p of this.pedals.values()) p.dispose();
    try { this.input.disconnect(); this.output.disconnect(); } catch {}
  }
}

export function emptyRig() {
  return { pedals: [], amp: { on: false, model: 'clean', params: { gain: 4, bass: 5, mid: 5, treble: 5, presence: 5, master: 5 }, bright: false }, cab: { on: false, model: '2x12', mic: 'center', level: 2 } };
}

const P = (type, on = true, params = {}) => ({ id: uid('fx'), type, on, params: { ...pedalDefaults(type), ...params } });
const amp = (model, params, bright = false) => ({ on: true, model, params: { gain: 5, bass: 5, mid: 5, treble: 5, presence: 5, master: 5, ...params }, bright });
const cab = (model, mic = 'center') => ({ on: true, model, mic, level: 2 });

export const RIG_PRESETS = [
  { id: 'glass', name: 'Glass Clean', jp: 'ガラスのクリーン', build: () => ({ pedals: [P('comp', true, { sustain: 4 }), P('chorus', true, { rate: 2.5, depth: 5, mix: 5 }), P('delay', true, { time: 420, fb: 3.5, mix: 3 }), P('reverb', true, { decay: 3.4, mix: 4 })], amp: amp('clean', { gain: 3, treble: 6, presence: 6 }, true), cab: cab('2x12') }) },
  { id: 'blues', name: 'Blues Crunch', jp: 'ブルースの歪み', build: () => ({ pedals: [P('gate', true), P('od', true, { drive: 3, tone: 5.5, level: 6 }), P('delay', false), P('reverb', true, { decay: 2.2, mix: 3 })], amp: amp('crunch', { gain: 5, mid: 6 }), cab: cab('2x12') }) },
  { id: 'stadium', name: 'Stadium Lead', jp: 'スタジアムのリード', build: () => ({ pedals: [P('gate', true, { thresh: -58 }), P('dist', false), P('delay', true, { time: 460, fb: 4, mix: 3.5 }), P('reverb', true, { decay: 4.5, mix: 3.5 })], amp: amp('lead', { gain: 7, bass: 6, mid: 4, treble: 6 }), cab: cab('4x12') }) },
  { id: 'shoegaze', name: 'Shoegaze Wall', jp: 'シューゲイザーの壁', build: () => ({ pedals: [P('fuzz', true, { fuzz: 8, tone: 4 }), P('flanger', false), P('chorus', true, { rate: 1.5, depth: 7, mix: 6 }), P('delay', true, { time: 640, fb: 6, mix: 5 }), P('reverb', true, { decay: 8.5, mix: 7, tone: 4 })], amp: amp('crunch', { gain: 4, treble: 4 }), cab: cab('4x12', 'edge') }) },
  { id: 'funk', name: 'Funk Wah', jp: 'ファンクのワウ', build: () => ({ pedals: [P('comp', true, { sustain: 6, attack: 3 }), P('wah', true), P('reverb', true, { decay: 1.2, mix: 2 })], amp: amp('clean', { gain: 2, mid: 6, treble: 6 }, true), cab: cab('1x12') }) },
  { id: 'surf', name: 'Surf Tremolo', jp: 'サーフのトレモロ', build: () => ({ pedals: [P('trem', true, { rate: 6, depth: 6 }), P('reverb', true, { decay: 2.6, mix: 6, tone: 7 })], amp: amp('clean', { gain: 4, treble: 7 }, true), cab: cab('1x12') }) },
  { id: 'bassdeep', name: 'Deep Bass', jp: '深いベース', build: () => ({ pedals: [P('comp', true, { sustain: 5, attack: 5 })], amp: amp('bass', { gain: 4, bass: 6, mid: 5, treble: 4 }), cab: cab('8x10') }) },
  { id: 'bassdrive', name: 'Grit Bass', jp: '歪みベース', build: () => ({ pedals: [P('comp', true), P('od', true, { drive: 5, tone: 4, level: 6 })], amp: amp('bass', { gain: 6, bass: 6, mid: 6 }), cab: cab('1x15') }) },
  { id: 'dream', name: 'Dream Keys', jp: '夢の鍵盤', build: () => ({ pedals: [P('chorus', true, { rate: 1.2, depth: 4, mix: 4 }), P('delay', true, { time: 520, fb: 4.5, mix: 3, tone: 4 }), P('reverb', true, { decay: 5.5, mix: 5 })], amp: { ...emptyRig().amp }, cab: { ...emptyRig().cab } }) },
  { id: 'di', name: 'Direct', jp: '素の音（DI）', build: () => emptyRig() },
];

export function rigPreset(id) {
  const p = RIG_PRESETS.find((r) => r.id === id) || RIG_PRESETS[RIG_PRESETS.length - 1];
  return p.build();
}

export function defaultRig(kind, inst) {
  if (kind === 'audio') return rigPreset('blues');
  if (inst === 'eguitar') return rigPreset('glass');
  if (inst === 'bass') return rigPreset('bassdeep');
  return emptyRig();
}

export function newPedal(type) { return P(type, true); }
