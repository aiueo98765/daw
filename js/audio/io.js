// オーディオインターフェース：入力デバイス・チャンネル・入力ゲイン・モニター・出力先・チューナー
import { settings, dbToGain, bus } from '../util.js';

export const io = {
  ctx: null,
  stream: null,
  src: null,
  split: null,
  merge: null,
  gain: null,       // 入力ゲイン
  node: null,       // 加工前の入力（録音はここから）
  analyser: null,
  ready: false,
  info: { label: '', channels: 0, sampleRate: 0, latency: 0 },

  attach(ctx) {
    this.ctx = ctx;
    this.gain = ctx.createGain();
    this.gain.gain.value = dbToGain(settings.get('inputGainDb'));
    this.node = this.gain;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 4096; // ベースの開放E（41Hz）まで測れる長さ
    this.gain.connect(this.analyser);
  },

  async devices() {
    if (!navigator.mediaDevices?.enumerateDevices) return { inputs: [], outputs: [] };
    const list = await navigator.mediaDevices.enumerateDevices();
    return {
      inputs: list.filter((d) => d.kind === 'audioinput'),
      outputs: list.filter((d) => d.kind === 'audiooutput'),
    };
  },

  async open(deviceId = settings.get('inputId'), ch = settings.get('inputCh')) {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('このブラウザは音声入力に対応していません');
    this.close();
    const constraints = {
      audio: {
        echoCancellation: false, noiseSuppression: false, autoGainControl: false,
        channelCount: { ideal: 2 }, latency: { ideal: 0 },
        sampleRate: { ideal: this.ctx.sampleRate },
      },
    };
    if (deviceId) constraints.audio.deviceId = { exact: deviceId };
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia(constraints); }
    catch (e) {
      if (deviceId && (e.name === 'OverconstrainedError' || e.name === 'NotFoundError')) {
        delete constraints.audio.deviceId;
        stream = await navigator.mediaDevices.getUserMedia(constraints);
      } else throw e;
    }
    this.stream = stream;
    const track = stream.getAudioTracks()[0];
    const s = track.getSettings ? track.getSettings() : {};
    this.info = { label: track.label || '入力', channels: s.channelCount || 1, sampleRate: s.sampleRate || this.ctx.sampleRate, latency: s.latency || 0 };
    settings.set('inputId', s.deviceId || deviceId || '');
    this.src = this.ctx.createMediaStreamSource(stream);
    this.split = this.ctx.createChannelSplitter(2);
    this.merge = this.ctx.createChannelMerger(2);
    this.src.connect(this.split);
    this.route(ch);
    this.merge.connect(this.gain);
    this.ready = true;
    track.addEventListener('ended', () => { this.close(); bus.emit('io'); });
    bus.emit('io');
    return this.info;
  },

  route(ch) {
    settings.set('inputCh', ch);
    if (!this.split) return;
    try { this.split.disconnect(); } catch {}
    const one = this.info.channels < 2;
    if (ch === 'ST' && !one) {
      this.split.connect(this.merge, 0, 0);
      this.split.connect(this.merge, 1, 1);
    } else {
      const idx = ch === 'R' && !one ? 1 : 0;
      this.split.connect(this.merge, idx, 0);
      this.split.connect(this.merge, idx, 1);
    }
  },

  setGainDb(db) {
    settings.set('inputGainDb', db);
    if (this.gain) {
      if (this._floor && this.gain.gain.value > 0) this._floor *= dbToGain(db) / this.gain.gain.value; // 雑音の記憶もゲインに合わせる
      this.gain.gain.setTargetAtTime(dbToGain(db), this.ctx.currentTime, 0.01);
    }
  },

  close() {
    if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
    try { this.src && this.src.disconnect(); this.merge && this.merge.disconnect(); this.split && this.split.disconnect(); } catch {}
    this.stream = null; this.src = null; this.split = null; this.merge = null;
    this.ready = false;
  },

  async setOutput(id) {
    settings.set('outputId', id);
    if (this.ctx && this.ctx.setSinkId) {
      try { await this.ctx.setSinkId(id || ''); return true; } catch (e) { console.warn(e); return false; }
    }
    return false;
  },

  peak() {
    if (!this.analyser) return 0;
    const a = this._buf || (this._buf = new Float32Array(this.analyser.fftSize));
    this.analyser.getFloatTimeDomainData(a);
    let p = 0;
    for (let i = 0; i < a.length; i++) { const v = Math.abs(a[i]); if (v > p) p = v; }
    return p;
  },

  // チューナー：自己相関（YIN の簡易版）で基本周波数を求める
  pitch() {
    if (!this.analyser || !this.ready) return null;
    const a = this._buf || (this._buf = new Float32Array(this.analyser.fftSize));
    this.analyser.getFloatTimeDomainData(a);
    const N = a.length;
    let rms = 0;
    for (let i = 0; i < N; i++) rms += a[i] * a[i];
    rms = Math.sqrt(rms / N);
    // 部屋の雑音（ファンやハム）の大きさを覚えておき、それより十分大きい音だけ測る
    const fl = this._floor ?? 0.002;
    this._floor = rms < fl ? fl + (rms - fl) * 0.15 : fl * 1.004;
    if (rms < Math.max(0.0025, this._floor * 4)) return null; // 静かな瞬間の雑音より 12dB 上
    const sr = this.ctx.sampleRate;
    const maxLag = Math.min(N >> 1, Math.floor(sr / 38));
    const minLag = Math.floor(sr / 1400);
    const W = N - maxLag;
    const d = this._d || (this._d = new Float32Array(N >> 1));
    const raw = this._raw || (this._raw = new Float32Array(N >> 1));
    let run = 0;
    d[0] = 1;
    for (let lag = 1; lag < maxLag; lag++) {
      let s = 0;
      for (let i = 0; i < W; i++) { const x = a[i] - a[i + lag]; s += x * x; }
      raw[lag] = s;
      run += s;
      d[lag] = run > 0 ? (s * lag) / run : 1;
    }
    // YIN：しきい値を下回る最初の谷。なければ全体の最小（声や息の混じる音でも拾う）
    let tau = -1, best = minLag;
    for (let lag = minLag; lag < maxLag; lag++) {
      if (d[lag] < d[best]) best = lag;
      if (d[lag] < 0.15) {
        // しきい値の下にいる間で一番深い所（低い音は谷が広く、雑音で小さなくぼみができる）
        tau = lag;
        while (lag + 1 < maxLag && d[lag + 1] < 0.15) { lag++; if (raw[lag] < raw[tau]) tau = lag; }
        break;
      }
    }
    if (tau < 0 && d[best] < 0.4) {
      // しきい値に届かないときは、一番深い谷と同じくらい深い「最初の」谷を選ぶ（1オクターブ下に化けない）
      const lim = d[best] + 0.08;
      for (let lag = minLag; lag <= best; lag++) {
        if (d[lag] < lim) {
          tau = lag;
          while (lag + 1 < maxLag && d[lag + 1] < lim) { lag++; if (raw[lag] < raw[tau]) tau = lag; }
          break;
        }
      }
    }
    if (tau < 1) return null;
    // 細かい位置は正規化前の差分で補間する（正規化した曲線だと低い側へずれる）
    const x0 = raw[tau - 1], x1 = raw[tau], x2 = tau + 1 < maxLag ? raw[tau + 1] : x1;
    const den = x0 + x2 - 2 * x1;
    const t = den ? tau + (x0 - x2) / (2 * den) : tau;
    const f = sr / t;
    const midi = 69 + 12 * Math.log2(f / 440);
    const n = Math.round(midi);
    return { f, midi: n, cents: (midi - n) * 100 };
  },
};

// 入力を開けなかった理由を、次にすることと一緒に返す
export function inputError(e) {
  const n = e && e.name;
  if (n === 'NotAllowedError' || n === 'SecurityError') return 'マイクの使用が許可されていません。アドレスバー左のマークから「マイク」を許可して、もう一度押してください';
  if (n === 'NotFoundError') return '入力機器が見つかりません。オーディオインターフェースかマイクをつないでから、もう一度押してください';
  if (n === 'NotReadableError' || n === 'AbortError') return 'ほかのアプリが入力を使っています（DAW・通話アプリなど）。閉じてからもう一度押してください';
  if (n === 'OverconstrainedError') return '選んだ入力が見つかりません。入力を「既定の入力」に戻して試してください';
  return '入力を開けませんでした：' + ((e && (e.message || e.name)) || e);
}
