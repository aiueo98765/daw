// AudioWorklet 群：録音・ノイズゲート・オートワウ

class Recorder extends AudioWorkletProcessor {
  constructor() {
    super();
    this.rec = false;
    this.size = 4096;
    this.chunk = null;
    this.fill = 0;
    this.start = 0;
    this.nch = 2;
    this.port.onmessage = (e) => {
      const m = e.data;
      if (m === 'start') { this.rec = true; this.chunk = null; this.fill = 0; }
      else if (m === 'stop') { this.flush(); this.rec = false; this.port.postMessage({ type: 'done' }); }
    };
  }
  flush() {
    if (this.chunk && this.fill > 0) {
      const ch = this.chunk.map((c) => c.slice(0, this.fill));
      this.port.postMessage({ type: 'data', frame: this.start, ch }, ch.map((c) => c.buffer));
    }
    this.chunk = null; this.fill = 0;
  }
  process(inputs) {
    const inp = inputs[0];
    if (!this.rec) return true;
    const n = inp && inp.length ? inp[0].length : 128;
    if (!this.chunk) {
      this.chunk = [new Float32Array(this.size), new Float32Array(this.size)];
      this.start = currentFrame;
      this.fill = 0;
    }
    for (let c = 0; c < 2; c++) {
      const src = inp && inp.length ? inp[Math.min(c, inp.length - 1)] : null;
      if (src) this.chunk[c].set(src, this.fill);
    }
    this.fill += n;
    if (this.fill >= this.size) this.flush();
    return true;
  }
}
registerProcessor('aurum-recorder', Recorder);

class Gate extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'threshold', defaultValue: -60, minValue: -100, maxValue: 0, automationRate: 'k-rate' },
      { name: 'release', defaultValue: 0.09, minValue: 0.005, maxValue: 2, automationRate: 'k-rate' },
    ];
  }
  constructor() { super(); this.env = 0; this.g = 0; this.hold = 0; }
  process(inputs, outputs, p) {
    const inp = inputs[0], out = outputs[0];
    if (!inp || !inp.length) return true;
    const thr = Math.pow(10, p.threshold[0] / 20);
    const relC = Math.exp(-1 / (p.release[0] * sampleRate));
    const attC = Math.exp(-1 / (0.0008 * sampleRate));
    const envRel = Math.exp(-1 / (0.03 * sampleRate));
    const holdN = 0.02 * sampleRate;
    const n = inp[0].length;
    for (let i = 0; i < n; i++) {
      let a = 0;
      for (let c = 0; c < inp.length; c++) { const v = Math.abs(inp[c][i]); if (v > a) a = v; }
      this.env = a > this.env ? a : this.env * envRel;
      let target;
      if (this.env > thr) { target = 1; this.hold = holdN; }
      else if (this.hold > 0) { target = 1; this.hold--; }
      else target = 0;
      const k = target > this.g ? attC : relC;
      this.g = target + (this.g - target) * k;
      for (let c = 0; c < out.length; c++) out[c][i] = (inp[Math.min(c, inp.length - 1)][i]) * this.g;
    }
    return true;
  }
}
registerProcessor('aurum-gate', Gate);

class AutoWah extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'sens', defaultValue: 0.6, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'range', defaultValue: 0.6, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'reso', defaultValue: 0.5, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'mix', defaultValue: 1, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
    ];
  }
  constructor() { super(); this.env = 0; this.s = [[0, 0], [0, 0]]; }
  process(inputs, outputs, p) {
    const inp = inputs[0], out = outputs[0];
    if (!inp || !inp.length) return true;
    const sens = p.sens[0], range = p.range[0], q = 0.7 + p.reso[0] * 9, mix = p.mix[0];
    const k = 1 / q;
    const att = Math.exp(-1 / (0.004 * sampleRate)), rel = Math.exp(-1 / (0.12 * sampleRate));
    const n = inp[0].length;
    const nch = Math.min(out.length, 2);
    for (let i = 0; i < n; i++) {
      let a = 0;
      for (let c = 0; c < inp.length; c++) a = Math.max(a, Math.abs(inp[c][i]));
      this.env = a > this.env ? a + (this.env - a) * att : a + (this.env - a) * rel;
      const e = Math.min(1, this.env * (2 + sens * 40));
      const fc = 320 * Math.pow(2, e * (1 + range * 4.2));
      const g = Math.tan((Math.PI * Math.min(fc, sampleRate * 0.45)) / sampleRate);
      const a1 = 1 / (1 + g * (g + k)), a2 = g * a1, a3 = g * a2;
      for (let c = 0; c < nch; c++) {
        const x = inp[Math.min(c, inp.length - 1)][i];
        const st = this.s[c];
        const v3 = x - st[1];
        const v1 = a1 * st[0] + a2 * v3;
        const v2 = st[1] + a2 * st[0] + a3 * v3;
        st[0] = 2 * v1 - st[0];
        st[1] = 2 * v2 - st[1];
        const bp = v1, lp = v2;
        const wet = (bp * 2.2 + lp * 0.5);
        out[c][i] = x * (1 - mix) + wet * mix;
      }
    }
    return true;
  }
}
registerProcessor('aurum-autowah', AutoWah);
