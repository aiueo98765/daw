// Web MIDI：つないだ鍵盤で、選んでいるトラックの楽器を弾く（サステインペダル対応）
import { bus, settings } from './util.js';
import { engine } from './audio/engine.js';
import { curTrack } from './project.js';

let access = null;
const held = new Map(); // note → 楽器

function target() {
  const t = curTrack();
  return t && t.kind === 'inst' ? t.inst : 'piano';
}

function onMsg(e) {
  const [st, d1, d2] = e.data;
  const cmd = st & 0xf0;
  if (cmd === 0x90 && d2 > 0) {
    const type = target();
    held.set(d1, type);
    engine.noteOn(type, d1, Math.pow(d2 / 127, 0.85));
    bus.emit('midi-note', { m: d1, on: true });
  } else if (cmd === 0x80 || (cmd === 0x90 && d2 === 0)) {
    const type = held.get(d1) || target();
    held.delete(d1);
    engine.noteOff(type, d1);
    bus.emit('midi-note', { m: d1, on: false });
  } else if (cmd === 0xb0) {
    if (d1 === 64) engine.sustain(target(), d2 >= 64);
    if (d1 === 120 || d1 === 123) engine.allNotesOff();
  }
}

function bind() {
  if (!access) return;
  for (const inp of access.inputs.values()) inp.onmidimessage = onMsg;
}

export const midiApi = {
  enabled: false,
  supported: !!navigator.requestMIDIAccess,
  names() { return access ? [...access.inputs.values()].map((i) => i.name) : []; },
  async enable() {
    if (!navigator.requestMIDIAccess) return false;
    try {
      access = await navigator.requestMIDIAccess({ sysex: false });
      access.onstatechange = () => { bind(); bus.emit('midi'); };
      bind();
      this.enabled = true;
      settings.set('midiAuto', true);
      bus.emit('midi');
      return true;
    } catch { return false; }
  },
  // 以前に許可していれば、黙ってつなぐ（許可ダイアログは出さない）
  async auto() {
    if (!navigator.requestMIDIAccess || !settings.get('midiAuto')) return;
    try {
      const st = await navigator.permissions.query({ name: 'midi' });
      if (st.state !== 'granted') return;
    } catch { return; }
    await this.enable();
  },
};
