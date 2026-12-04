// アナログ VU メーター（暖色のバックライト・針の慣性つき）
const MARKS = [-20, -10, -7, -5, -3, -2, -1, 0, 1, 2, 3];
const LABELS = { '-20': '20', '-10': '10', '-7': '7', '-5': '5', '-3': '3', '0': '0', '3': '+3' };
const lin = (vu) => Math.pow(10, vu / 20);
const pos = (vu) => (lin(vu) - lin(-20)) / (lin(3) - lin(-20));

export class VU {
  constructor(canvas, label = '') {
    this.c = canvas;
    this.g = canvas.getContext('2d');
    this.label = label;
    this.v = -22;
    this.last = performance.now();
    this.peakT = 0;
    this.w = 0; this.h = 0;
    this.face = null;
  }
  resize() {
    const dpr = Math.min(2, devicePixelRatio || 1);
    const w = this.c.clientWidth, h = this.c.clientHeight;
    if (!w || !h) return false;
    if (w !== this.w || h !== this.h) {
      this.w = w; this.h = h;
      this.c.width = Math.round(w * dpr); this.c.height = Math.round(h * dpr);
      this.dpr = dpr;
      this.face = this.renderFace();
    }
    return true;
  }
  geom() {
    const w = this.w, h = this.h;
    return { cx: w / 2, cy: h * 1.32, r: h * 1.08, a0: -0.82, a1: 0.82 };
  }
  renderFace() {
    const c = document.createElement('canvas');
    c.width = this.c.width; c.height = this.c.height;
    const g = c.getContext('2d');
    g.scale(this.dpr, this.dpr);
    const { w, h } = this;
    const bg = g.createRadialGradient(w / 2, h * 0.9, 4, w / 2, h * 0.7, w * 0.75);
    bg.addColorStop(0, '#fff1c9'); bg.addColorStop(0.55, '#f0d496'); bg.addColorStop(1, '#a9824a');
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    const { cx, cy, r, a0, a1 } = this.geom();
    const ang = (vu) => a0 + (a1 - a0) * pos(vu) - Math.PI / 2;
    // 赤ゾーン
    g.lineWidth = Math.max(2, h * 0.05);
    g.strokeStyle = 'rgba(178,32,24,.85)';
    g.beginPath(); g.arc(cx, cy, r * 0.86, ang(0), ang(3)); g.stroke();
    g.strokeStyle = 'rgba(40,28,14,.8)';
    g.lineWidth = 1;
    g.beginPath(); g.arc(cx, cy, r * 0.86, ang(-20), ang(0)); g.stroke();
    g.font = `600 ${Math.max(7, h * 0.15)}px Montserrat, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const m of MARKS) {
      const a = ang(m);
      const r1 = r * 0.86, r2 = r * (m % 1 === 0 && LABELS[m] ? 0.93 : 0.9);
      g.strokeStyle = m > 0 ? 'rgba(170,30,20,.95)' : 'rgba(40,28,14,.9)';
      g.lineWidth = LABELS[m] ? 1.4 : 1;
      g.beginPath(); g.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); g.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2); g.stroke();
      if (LABELS[m]) {
        g.fillStyle = m > 0 ? '#a3241a' : '#3a2a16';
        g.fillText(LABELS[m], cx + Math.cos(a) * r * 1.0, cy + Math.sin(a) * r * 1.0);
      }
    }
    g.fillStyle = 'rgba(58,42,22,.85)';
    g.font = `italic 600 ${Math.max(8, h * 0.2)}px "Cormorant Garamond", serif`;
    g.fillText('VU', w / 2, h * 0.62);
    g.font = `700 ${Math.max(6, h * 0.12)}px Montserrat, sans-serif`;
    g.fillStyle = 'rgba(58,42,22,.6)';
    g.fillText(this.label, w * 0.12, h * 0.82);
    // 内側の影
    const vg = g.createLinearGradient(0, 0, 0, h);
    vg.addColorStop(0, 'rgba(0,0,0,.35)'); vg.addColorStop(0.18, 'rgba(0,0,0,0)'); vg.addColorStop(0.85, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.4)');
    g.fillStyle = vg; g.fillRect(0, 0, w, h);
    return c;
  }
  draw(rms, peak) {
    if (!this.resize()) return;
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const target = Math.max(-22, Math.min(4, 20 * Math.log10(Math.max(rms, 1e-6)) + 18));
    const k = 1 - Math.exp(-dt / (target > this.v ? 0.09 : 0.16));
    this.v += (target - this.v) * k;
    if (peak > 0.97) this.peakT = now;
    const g = this.g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this.face, 0, 0);
    g.scale(this.dpr, this.dpr);
    const { cx, cy, r, a0, a1 } = this.geom();
    const a = a0 + (a1 - a0) * Math.max(-0.04, Math.min(1.06, pos(Math.max(-20.5, this.v)))) - Math.PI / 2;
    const tipR = r * 0.95, baseR = r * 0.22;
    g.save();
    g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 3; g.shadowOffsetX = 1.5; g.shadowOffsetY = 1.5;
    g.strokeStyle = '#1b130b'; g.lineWidth = 1.3;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * baseR, cy + Math.sin(a) * baseR);
    g.lineTo(cx + Math.cos(a) * tipR, cy + Math.sin(a) * tipR);
    g.stroke();
    g.restore();
    const on = now - this.peakT < 400;
    g.fillStyle = on ? '#ff3b2a' : 'rgba(90,30,20,.35)';
    if (on) { g.shadowColor = '#ff3b2a'; g.shadowBlur = 8; }
    g.beginPath(); g.arc(this.w * 0.88, this.h * 0.22, Math.max(2, this.h * 0.06), 0, Math.PI * 2); g.fill();
    g.shadowBlur = 0;
  }
}
