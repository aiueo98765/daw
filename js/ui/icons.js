// SVG アイコン（UI 用）と、曲アイコン用の刻印グリフ・素材
import { h } from '../util.js';

const UI = {
  play: '<path d="M7 4.6v14.8L19.2 12z" fill="currentColor" stroke="none"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="1.6" fill="currentColor" stroke="none"/>',
  record: '<circle cx="12" cy="12" r="6.4" fill="currentColor" stroke="none"/>',
  pause: '<rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none"/>',
  rewind: '<path d="M6 5v14"/><path d="M19 5.5 9 12l10 6.5z" fill="currentColor"/>',
  loop: '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
  metronome: '<path d="M9.2 3h5.6l4.2 18H5z"/><path d="m12 15.5 5.5-9.5"/><path d="M7.3 15.5h9.4"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  scissors: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.1 15.9"/><path d="m14.5 14.5 5.5 5.5"/><path d="M8.1 8.1 12 12"/>',
  magnet: '<path d="m6 15-4-4 6.75-6.77a7.79 7.79 0 0 1 11 11L13 22l-4-4 6.39-6.36a2.14 2.14 0 0 0-3-3L6 15"/><path d="m5 8 4 4"/><path d="m12 15 4 4"/>',
  zoomIn: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3M11 8v6M8 11h6"/>',
  zoomOut: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3M8 11h6"/>',
  mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M19 10v1a7 7 0 0 1-14 0v-1"/><path d="M12 18v4M8 22h8"/>',
  headphones: '<path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"/>',
  library: '<rect x="3" y="3" width="7.5" height="7.5" rx="1.8"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.8"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.8"/><circle cx="17.25" cy="17.25" r="3.75"/>',
  studio: '<rect x="2.5" y="4" width="9" height="4" rx="1"/><rect x="8.5" y="10" width="13" height="4" rx="1"/><rect x="4.5" y="16" width="8" height="4" rx="1"/>',
  amp: '<rect x="2.5" y="5" width="19" height="15" rx="2"/><path d="M2.5 10h19"/><circle cx="8" cy="15" r="2.6"/><circle cx="16" cy="15" r="2.6"/><path d="M6 7.5h.01M9 7.5h.01M12 7.5h.01"/>',
  pedal: '<rect x="5" y="2.5" width="14" height="19" rx="2.5"/><circle cx="9" cy="7" r="1.6"/><circle cx="15" cy="7" r="1.6"/><circle cx="12" cy="16" r="2.6"/><path d="M12 11h.01"/>',
  chords: '<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2" fill="currentColor"/>',
  grand: '<path d="M3.5 13V4.5h8.5a8.5 8.5 0 0 1 8.5 8.5z"/><path d="M3.5 13v6.5h17V13"/><path d="M7.5 13v4M11 13v4M14.5 13v4M18 13v4"/>',
  piano: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M8 13v7M12 13v7M16 13v7"/><path d="M6.5 4v9h3V4M14.5 4v9h3V4" fill="currentColor"/>',
  guitar: '<path d="m11.9 12.1 4.5-4.5"/><path d="M20.1 2.3a1 1 0 0 0-1.4 0l-1.1 1.1A2 2 0 0 0 17 4.8v1.4a2 2 0 0 1-.6 1.4 2 2 0 0 1 1.4-.6h1.3a2 2 0 0 0 1.4-.6L21.7 5.3a1 1 0 0 0 0-1.4z"/><path d="m6 16 2 2"/><path d="M8.2 9.9C8.7 8.8 9.8 8 11 8c2.8 0 5 2.2 5 5 0 1.2-.8 2.3-1.9 2.8l-.9.4A2 2 0 0 0 12 18a4 4 0 0 1-4 4c-3.3 0-6-2.7-6-6a4 4 0 0 1 4-4 2 2 0 0 0 1.8-1.2z"/>',
  bass: '<path d="M13 11 21 3"/><path d="m19.5 1.5 3 3"/><path d="M10.6 9.3C9.1 8 6.6 8 5 9.6c-1.4 1.4-1.6 3.4-.7 5-1.2.4-2 1.6-1.8 3 .3 1.9 2.2 3.3 4.2 3 1.4-.2 2.5-1.1 2.8-2.4 1.6.9 3.6.7 5-.7 1.6-1.6 1.6-4.1.3-5.6"/><path d="m7 15 2 2"/>',
  eguitar: '<path d="m12 12 8.5-8.5"/><path d="m19 2 3 3"/><path d="M9.5 8.5 7 6 4.5 8.5l1.5 1.5C3 11 2 14 3.5 17s5 4 7.5 2.5c1.5-.9 1.8-2.7 1-4 1.3.3 2.6-.4 3-1.6l-2.5-2.5"/><path d="m7.5 15 1.5 1.5"/>',
  wave: '<path d="M2 12h1.5M6 8v8M10 4v16M14 7v10M18 9.5v5M21.5 12H22"/>',
  download: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  edit: '<path d="M21.2 6.8a2.8 2.8 0 0 0-4-4L3.8 16.2 3 21l4.8-.8z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  power: '<path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.8 0"/>',
  plug: '<path d="M12 22v-5"/><path d="M9 8V2M15 8V2"/><path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8z"/>',
  sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  keyboard: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 13h.01M10 13h.01M14 13h.01M18 13h.01M8 16.5h8"/>',
  fork: '<path d="M12 22v-8"/><path d="M8 3v7a4 4 0 0 0 8 0V3"/>',
  sparkles: '<path d="M11 3l1.9 5.1L18 10l-5.1 1.9L11 17l-1.9-5.1L4 10l5.1-1.9z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
  cube: '<path d="M21 16V8a2 2 0 0 0-1-1.7l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.7l7 4a2 2 0 0 0 2 0l7-4a2 2 0 0 0 1-1.7z"/><path d="M3.3 7 12 12l8.7-5M12 22V12"/>',
  more: '<circle cx="5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="19" cy="12" r="1.4" fill="currentColor"/>',
  note: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  volume: '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>',
  chevronL: '<path d="m15 18-6-6 6-6"/>',
  chevronR: '<path d="m9 18 6-6-6-6"/>',
  chevronD: '<path d="m6 9 6 6 6-6"/>',
  chevronU: '<path d="m18 15-6-6-6 6"/>',
  arrowDown: '<path d="M12 4v16M6 14l6 6 6-6"/>',
  arrowUp: '<path d="M12 20V4M6 10l6-6 6 6"/>',
  follow: '<path d="M4 12h14"/><path d="m13 6 6 6-6 6"/><path d="M4 5v14"/>',
  save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/>',
  tap: '<path d="M9 11V6a2 2 0 0 1 4 0v5"/><path d="M13 10a2 2 0 0 1 4 0v2"/><path d="M17 12a2 2 0 0 1 4 0v3a7 7 0 0 1-7 7h-1.5a6 6 0 0 1-4.6-2.2L4.6 16a2 2 0 0 1 3-2.6L9 15"/>',
  cinema: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/>',
  palette: '<circle cx="13.5" cy="6.5" r="1" fill="currentColor"/><circle cx="17.5" cy="10.5" r="1" fill="currentColor"/><circle cx="8.5" cy="7.5" r="1" fill="currentColor"/><circle cx="6.5" cy="12.5" r="1" fill="currentColor"/><path d="M12 2a10 10 0 0 0 0 20 2 2 0 0 0 1.7-3c-.6-1 .1-2.3 1.3-2.3H17a5 5 0 0 0 5-5C22 6.5 17.5 2 12 2z"/>',
  pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  grip: '<circle cx="9" cy="6" r="1.2" fill="currentColor"/><circle cx="15" cy="6" r="1.2" fill="currentColor"/><circle cx="9" cy="12" r="1.2" fill="currentColor"/><circle cx="15" cy="12" r="1.2" fill="currentColor"/><circle cx="9" cy="18" r="1.2" fill="currentColor"/><circle cx="15" cy="18" r="1.2" fill="currentColor"/>',
};

export function icon(name, cls = '') {
  const body = UI[name] || UI.note;
  return `<svg class="ico ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

// ── 曲アイコン用の刻印グリフ（64×64、線画） ──
function star(cx, cy, R, r, n = 5, rot = -90) {
  const pts = [];
  for (let i = 0; i < n * 2; i++) {
    const a = ((rot + (i * 180) / n) * Math.PI) / 180;
    const rr = i % 2 ? r : R;
    pts.push((cx + Math.cos(a) * rr).toFixed(1) + ',' + (cy + Math.sin(a) * rr).toFixed(1));
  }
  return `<polygon points="${pts.join(' ')}"/>`;
}
function petals(n, len, w, cy = 32) {
  let s = '';
  for (let i = 0; i < n; i++) {
    s += `<path transform="rotate(${(360 / n) * i} 32 ${cy})" d="M32 ${cy} C${32 - w} ${cy - len * 0.35} ${32 - w * 0.8} ${cy - len} 32 ${cy - len} C${32 + w * 0.8} ${cy - len} ${32 + w} ${cy - len * 0.35} 32 ${cy}z"/>`;
  }
  return s;
}
function rays(n, r1, r2) {
  let s = '';
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    s += `<path d="M${(32 + Math.cos(a) * r1).toFixed(1)} ${(32 + Math.sin(a) * r1).toFixed(1)}L${(32 + Math.cos(a) * r2).toFixed(1)} ${(32 + Math.sin(a) * r2).toFixed(1)}"/>`;
  }
  return s;
}

export const GLYPHS = {
  note: '<path d="M24 46V16l24-6v30"/><circle cx="18" cy="46" r="6"/><circle cx="42" cy="40" r="6"/>',
  eighth: '<path d="M28 46V12c6 4 14 6 14 16"/><circle cx="22" cy="46" r="6.5"/>',
  guitar: '<path d="M33 31 50 14"/><path d="m48 10 6 6"/><path d="M29 27c-4-3-10-3-14 1-3 3-3 7-1 10-3 2-4 7-1 10 4 4 10 4 13 0 2-2 2-5 1-7 3 0 6-2 6-5 0-4-2-7-4-9z"/><circle cx="21" cy="40" r="3"/><path d="m27 42-6 6"/>',
  piano: '<rect x="9" y="17" width="46" height="30" rx="3"/><path d="M18.2 31v16M27.4 31v16M36.6 31v16M45.8 31v16"/><path d="M15.5 17v14h5V17M24.5 17v14h5V17M38.5 17v14h5V17M47.5 17v14h5V17" fill="currentColor"/>',
  grand: '<path d="M12 40V12h18a22 22 0 0 1 22 22v2a4 4 0 0 1-4 4z"/><path d="M12 40v8h36v-8"/><path d="M18 40v5M24 40v5M30 40v5M36 40v5M42 40v5"/>',
  mic: '<rect x="24" y="8" width="16" height="28" rx="8"/><path d="M16 30a16 16 0 0 0 32 0"/><path d="M32 46v10M24 56h16"/><path d="M24 18h6M24 24h6"/>',
  headphones: '<path d="M10 40V32a22 22 0 0 1 44 0v8"/><rect x="8" y="36" width="10" height="18" rx="4"/><rect x="46" y="36" width="10" height="18" rx="4"/>',
  vinyl: '<circle cx="32" cy="32" r="23"/><circle cx="32" cy="32" r="16" opacity=".55"/><circle cx="32" cy="32" r="7"/><circle cx="32" cy="32" r="1.5" fill="currentColor"/>',
  cassette: '<rect x="8" y="15" width="48" height="34" rx="4"/><circle cx="22" cy="30" r="5"/><circle cx="42" cy="30" r="5"/><path d="M27 30h10"/><path d="M16 49l4-9h24l4 9"/>',
  amp: '<rect x="9" y="12" width="46" height="40" rx="4"/><path d="M9 22h46"/><circle cx="32" cy="38" r="10"/><circle cx="32" cy="38" r="3"/><path d="M15 17h.1M21 17h.1M27 17h.1"/>',
  drum: '<ellipse cx="32" cy="26" rx="20" ry="7"/><path d="M12 26v14c0 4 9 8 20 8s20-4 20-8V26"/><path d="m18 10 10 14M46 10 36 24"/>',
  heart: '<path d="M32 52S10 38 10 24a11 11 0 0 1 22-4 11 11 0 0 1 22 4c0 14-22 28-22 28z"/>',
  star: star(32, 34, 22, 9),
  sparkle: '<path d="M32 8c2 13 7 18 20 20-13 2-18 7-20 20-2-13-7-18-20-20 13-2 18-7 20-20z"/><path d="M50 44c.8 4 2.2 5.2 6 6-3.8.8-5.2 2-6 6-.8-4-2.2-5.2-6-6 3.8-.8 5.2-2 6-6z"/>',
  moon: '<path d="M44 42A19 19 0 1 1 30 11a15 15 0 0 0 14 31z"/><path d="m46 14 1.5 3.5L51 19l-3.5 1.5L46 24l-1.5-3.5L41 19l3.5-1.5z"/>',
  sun: '<circle cx="32" cy="32" r="10"/>' + rays(12, 16, 24),
  cloud: '<path d="M19 46h27a10 10 0 0 0 1-20 14 14 0 0 0-27 3 8.5 8.5 0 0 0-1 17z"/>',
  rain: '<path d="M19 36h27a9 9 0 0 0 1-18 13 13 0 0 0-25 3 7.5 7.5 0 0 0-3 15z"/><path d="m22 42-3 8M32 42l-3 8M42 42l-3 8"/>',
  snow: '<path d="M32 8v48M11 20l42 24M11 44l42-24"/><path d="m26 12 6 5 6-5M26 52l6-5 6 5M10 28l8 1-3-7M54 36l-8-1 3 7M10 36l8-1-3 7M54 28l-8 1 3-7"/>',
  bolt: '<path d="M36 6 14 36h15l-4 22 23-31H33z"/>',
  flame: '<path d="M32 57c-10 0-17-7-17-16 0-10 10-14 10-25 7 4 11 10 10 17 3-2 4-5 4-8 6 4 10 10 10 16 0 9-7 16-17 16z"/><path d="M32 57c-4 0-7-3-7-7 0-5 7-8 7-13 4 3 7 7 7 13 0 4-3 7-7 7z"/>',
  wave: '<path d="M6 26c6 0 7-7 13-7s7 7 13 7 7-7 13-7 7 7 13 7"/><path d="M6 38c6 0 7-7 13-7s7 7 13 7 7-7 13-7 7 7 13 7"/><path d="M6 50c6 0 7-7 13-7s7 7 13 7 7-7 13-7 7 7 13 7" opacity=".6"/>',
  leaf: '<path d="M13 51C13 27 29 12 53 11c0 23-15 40-40 40z"/><path d="M13 51 37 27"/>',
  sakura: petals(5, 20, 9) + '<circle cx="32" cy="32" r="3" fill="currentColor"/>',
  flower: petals(8, 18, 6) + '<circle cx="32" cy="32" r="5"/>',
  mountain: '<path d="M5 52 24 22l9 13 6-8 20 25z"/><circle cx="46" cy="16" r="5"/>',
  city: '<path d="M8 54V30h10v24M18 54V14h14v40M32 54V24h10v30M42 54V34h14v20"/><path d="M22 20h6M22 26h6M22 32h6M36 30h2M46 40h6"/>',
  car: '<path d="M8 42v-6l6-2 6-9c2-2 4-3 7-3h12c3 0 5 1 7 3l6 8 5 1c2 1 3 2 3 4v4z"/><circle cx="19" cy="43" r="5"/><circle cx="45" cy="43" r="5"/><path d="M24 31h20"/>',
  plane: '<path d="M30 8c2-2 4-2 4 0v16l20 12v5l-20-6v12l6 5v4l-8-3-8 3v-4l6-5V35l-20 6v-5l20-12z"/>',
  rocket: '<path d="M32 6c9 7 13 17 11 30H21c-2-13 2-23 11-30z"/><circle cx="32" cy="22" r="4"/><path d="m21 36-7 8 9-1M43 36l7 8-9-1M27 44l5 12 5-12"/>',
  coffee: '<path d="M10 26h36v12a14 14 0 0 1-14 14h-8a14 14 0 0 1-14-14z"/><path d="M46 30h3a6 6 0 0 1 0 12h-4"/><path d="M20 8c-2 3 2 6 0 10M28 8c-2 3 2 6 0 10M36 8c-2 3 2 6 0 10"/>',
  wine: '<path d="M20 8h24c0 15-4 22-12 22S20 23 20 8z"/><path d="M32 30v20M22 54h20"/><path d="M21 17h22"/>',
  cocktail: '<path d="M10 12h44L32 36z"/><path d="M32 36v16M22 54h20"/><circle cx="46" cy="10" r="5"/>',
  crown: '<path d="M10 46 13 18l11 12 8-16 8 16 11-12 3 28z"/><path d="M10 52h44"/><circle cx="32" cy="12" r="2" fill="currentColor"/>',
  diamond: '<path d="M18 12h28l10 14-24 28L8 26z"/><path d="M8 26h48M24 12l-4 14 12 28 12-28-4-14"/>',
  eye: '<path d="M4 32s10-16 28-16 28 16 28 16-10 16-28 16S4 32 4 32z"/><circle cx="32" cy="32" r="8"/><circle cx="32" cy="32" r="2.5" fill="currentColor"/>',
  cat: '<path d="M13 22 15 7l11 9h12l11-9 2 15v14c0 11-9 19-19 19S13 47 13 36z"/><path d="M24 33h.1M40 33h.1" stroke-width="5"/><path d="m29 40 3 2 3-2M8 40l10 1M8 46l10-2M56 40l-10 1M56 46l-10-2"/>',
  bird: '<path d="M6 30c8-1 14 3 18 8 4-11 13-20 26-22l8-2-4 7c-2 13-12 23-26 23-8 0-14-3-18-8z"/><circle cx="47" cy="20" r="1.5" fill="currentColor"/>',
  butterfly: '<path d="M32 22c-3-8-10-14-18-14-6 0-7 6-5 12s8 10 23 10z"/><path d="M32 22c3-8 10-14 18-14 6 0 7 6 5 12s-8 10-23 10z"/><path d="M32 32c-10 0-18 4-18 12 0 5 4 8 8 7 5-1 9-8 10-19zM32 32c10 0 18 4 18 12 0 5-4 8-8 7-5-1-9-8-10-19z"/><path d="M32 18v34"/>',
  feather: '<path d="M52 8C33 10 18 24 15 44l-5 12"/><path d="M52 8c-1 20-12 36-34 38"/><path d="M20 38h14M24 30h14M30 22h13"/>',
  key: '<circle cx="19" cy="32" r="10"/><circle cx="19" cy="32" r="3"/><path d="M29 32h27M48 32v8M54 32v6"/>',
  anchor: '<circle cx="32" cy="12" r="5"/><path d="M32 17v38M22 26h20"/><path d="M10 38c2 10 11 17 22 17s20-7 22-17"/><path d="m10 38-3 5M10 38l5 3M54 38l3 5M54 38l-5 3"/>',
  infinity: '<path d="M32 32c-6-8-10-12-16-12a12 12 0 0 0 0 24c6 0 10-4 16-12s10-12 16-12a12 12 0 0 1 0 24c-6 0-10-4-16-12z"/>',
  ghost: '<path d="M14 56V28a18 18 0 0 1 36 0v28l-6-5-6 5-6-5-6 5-6-5z"/><circle cx="25" cy="28" r="2.5" fill="currentColor"/><circle cx="39" cy="28" r="2.5" fill="currentColor"/>',
  planet: '<circle cx="32" cy="32" r="14"/><path d="M13 42c-6 4-8 8-6 10 3 4 20-2 36-13s24-22 21-26c-2-2-6-1-12 2"/>',
  bell: '<path d="M16 44h32l-4-6V26a12 12 0 0 0-24 0v12z"/><path d="M28 50a4 4 0 0 0 8 0"/><path d="M32 10V8"/>',
  hourglass: '<path d="M16 8h32M16 56h32"/><path d="M19 8c0 14 13 18 13 24S19 42 19 56M45 8c0 14-13 18-13 24s13 10 13 24"/><path d="M26 50h12l-6-6z" fill="currentColor"/>',
  compass: '<circle cx="32" cy="32" r="23"/><path d="m40 24-5 12-11 4 5-12z"/><circle cx="32" cy="32" r="1.5" fill="currentColor"/>',
};

export const GLYPH_NAMES = {
  note: '音符', eighth: '八分音符', guitar: 'ギター', piano: '鍵盤', grand: 'グランド', mic: 'マイク',
  headphones: 'ヘッドホン', vinyl: 'レコード', cassette: 'カセット', amp: 'アンプ', drum: 'ドラム',
  heart: 'ハート', star: '星', sparkle: 'きらめき', moon: '月', sun: '太陽', cloud: '雲', rain: '雨',
  snow: '雪', bolt: '稲妻', flame: '炎', wave: '波', leaf: '葉', sakura: '桜', flower: '花',
  mountain: '山', city: '街', car: '車', plane: '飛行機', rocket: 'ロケット', coffee: 'コーヒー',
  wine: 'ワイン', cocktail: 'カクテル', crown: '王冠', diamond: 'ダイヤ', eye: '瞳', cat: '猫',
  bird: '鳥', butterfly: '蝶', feather: '羽', key: '鍵', anchor: '錨', infinity: '無限',
  ghost: 'おばけ', planet: '惑星', bell: '鐘', hourglass: '砂時計', compass: '羅針盤',
};

export function glyphSvg(name, stroke = 3.2) {
  return `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${GLYPHS[name] || GLYPHS.note}</svg>`;
}

export const MATERIALS = [
  { id: 'gold', name: 'ゴールド' },
  { id: 'silver', name: 'シルバー' },
  { id: 'rose', name: 'ローズゴールド' },
  { id: 'copper', name: 'カッパー' },
  { id: 'black', name: 'ブラッククローム' },
  { id: 'walnut', name: 'ウォールナット' },
  { id: 'ivory', name: 'アイボリー' },
  { id: 'sapphire', name: 'サファイア' },
  { id: 'emerald', name: 'エメラルド' },
  { id: 'ruby', name: 'ルビー' },
  { id: 'aurora', name: 'オーロラ' },
  { id: 'glass', name: 'グラス' },
];

// 曲アイコン（メダリオン）を作る。spec = {type:'glyph', glyph, mat} | {type:'image', data}
export function medallion(spec, size = 64, extraClass = '') {
  spec = spec || { type: 'glyph', glyph: 'note', mat: 'gold' };
  const el = h('div', { class: `medal medal--${spec.type === 'image' ? 'image' : spec.mat || 'gold'} ${extraClass}`, style: `--ms:${size}px`, 'aria-hidden': 'true' });
  if (spec.type === 'image' && spec.data) {
    el.append(h('img', { src: spec.data, alt: '', draggable: 'false' }));
  } else {
    el.innerHTML = `<span class="medal-glyph">${glyphSvg(spec.glyph || 'note')}</span>`;
  }
  return el;
}
