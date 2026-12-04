// WAV 書き出し
import { engine, renderOffline } from './engine.js';

export function encodeWav(buf, bits = 24, normalize = false) {
  const nch = buf.numberOfChannels, len = buf.length, sr = buf.sampleRate;
  const chs = [];
  for (let c = 0; c < nch; c++) chs.push(buf.getChannelData(c));
  let gain = 1;
  if (normalize) {
    let pk = 0;
    for (const d of chs) for (let i = 0; i < len; i++) { const v = Math.abs(d[i]); if (v > pk) pk = v; }
    if (pk > 0) gain = 0.966 / pk; // -0.3 dBFS
  }
  const bps = bits / 8;
  const dataLen = len * nch * bps;
  const ab = new ArrayBuffer(44 + dataLen);
  const v = new DataView(ab);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + dataLen, true); w(8, 'WAVE');
  w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, nch, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * nch * bps, true); v.setUint16(32, nch * bps, true); v.setUint16(34, bits, true);
  w(36, 'data'); v.setUint32(40, dataLen, true);
  let o = 44;
  // 16bit はディザ（TPDF）をかける
  let seed = 22222;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (let i = 0; i < len; i++) {
    for (let c = 0; c < nch; c++) {
      let s = chs[c][i] * gain;
      if (bits === 16) {
        s = s * 32767 + (rnd() - rnd());
        s = Math.max(-32768, Math.min(32767, Math.round(s)));
        v.setInt16(o, s, true); o += 2;
      } else {
        s = Math.max(-1, Math.min(1, s));
        const x = Math.round(s * 8388607);
        v.setUint8(o, x & 0xff); v.setUint8(o + 1, (x >> 8) & 0xff); v.setUint8(o + 2, (x >> 16) & 0xff); o += 3;
      }
    }
  }
  return new Blob([ab], { type: 'audio/wav' });
}

export function projectEndBeat(p) {
  let end = 0;
  const spb = 60 / p.bpm;
  for (const t of p.tracks) for (const c of t.clips) {
    end = Math.max(end, t.kind === 'audio' ? c.start + c.dur / spb : c.start + c.len);
  }
  return end;
}

export async function exportProject(p, { range = 'all', bits = 24, normalize = true, tail = 2.5 } = {}) {
  await engine.ensureSamples();
  let from = 0, to = projectEndBeat(p);
  if (range === 'loop' && p.loop) { from = p.loop.start; to = p.loop.end; tail = 0.05; }
  if (to <= from) throw new Error('書き出す音がありません');
  const buf = await renderOffline(p, from, to, tail);
  return encodeWav(buf, bits, normalize);
}
