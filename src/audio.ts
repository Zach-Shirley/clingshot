// All sound is synthesised with Web Audio: no audio files.
// Music: an original, slow D-minor night theme (the Spire) and a B-minor variation with glassy bells (the Rift):
// warm pad, pulsing bass, plucked arpeggio, soft drums.

let ctx: AudioContext | null = null;
let master: GainNode, sfxBus: GainNode, musicBus: GainNode, verb: ConvolverNode, padFilter: BiquadFilterNode;
const KEY = 'clingshot';
const prefs = { music: localStorage.getItem(`${KEY}.music`) !== '0', sfx: localStorage.getItem(`${KEY}.sfx`) !== '0' };
const MUSIC_VOL = 0.3;

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = 0.85;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3;
  master.connect(comp).connect(ctx.destination);
  verb = ctx.createConvolver();
  const len = ctx.sampleRate * 3, buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
  verb.buffer = buf;
  const wet = ctx.createGain(); wet.gain.value = 0.35; verb.connect(wet).connect(master);
  sfxBus = ctx.createGain(); sfxBus.gain.value = prefs.sfx ? 0.8 : 0; sfxBus.connect(master);
  const sfxSend = ctx.createGain(); sfxSend.gain.value = 0.25; sfxBus.connect(sfxSend).connect(verb);
  musicBus = ctx.createGain(); musicBus.gain.value = prefs.music ? MUSIC_VOL : 0; musicBus.connect(master); musicBus.connect(verb);
  padFilter = ctx.createBiquadFilter(); padFilter.type = 'lowpass'; padFilter.frequency.value = 900; padFilter.Q.value = 0.7;
  padFilter.connect(musicBus);
  return ctx;
}
export function unlock() {
  const c = ensure();
  if (c && c.state === 'suspended') c.resume();
  if (c && !timer) startMusic();
}
export const getPrefs = () => ({ ...prefs });
export function setMusic(on: boolean) {
  prefs.music = on; localStorage.setItem(`${KEY}.music`, on ? '1' : '0');
  if (ctx) musicBus.gain.setTargetAtTime(on ? MUSIC_VOL : 0, ctx.currentTime, 0.1);
}
export function setSfx(on: boolean) {
  prefs.sfx = on; localStorage.setItem(`${KEY}.sfx`, on ? '1' : '0');
  if (ctx) sfxBus.gain.setTargetAtTime(on ? 0.8 : 0, ctx.currentTime, 0.05);
}
/** Muffles the music while a menu is open, opens it up during play. */
export function setIntensity(playing: boolean) {
  if (ctx) padFilter.frequency.setTargetAtTime(playing ? 1500 : 700, ctx.currentTime, 0.6);
}

const mtof = (m: number) => 440 * 2 ** ((m - 69) / 12);
function tone(bus: AudioNode, t: number, f: number, vol: number, dur: number, type: OscillatorType = 'sine', f2?: number, attack = 0.005) {
  const c = ctx!;
  const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(bus); o.start(t); o.stop(t + dur + 0.05);
}
let noiseBuf: AudioBuffer | null = null;
function noise(bus: AudioNode, t: number, vol: number, dur: number, freq: number, type: BiquadFilterType = 'bandpass', f2?: number) {
  const c = ctx!;
  if (!noiseBuf) {
    noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const n = c.createBufferSource(); n.buffer = noiseBuf;
  const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = 1.2;
  if (f2) f.frequency.exponentialRampToValueAtTime(f2, t + dur);
  const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  n.connect(f).connect(g).connect(bus); n.start(t); n.stop(t + dur + 0.05);
}
function pluck(bus: AudioNode, t: number, f: number, vol: number) {
  tone(bus, t, f, vol, 0.5, 'triangle');
  tone(bus, t, f * 2, vol * 0.3, 0.18, 'sine');
}

export type Sfx = 'launch' | 'stick' | 'bounce' | 'glint' | 'die' | 'win' | 'click' | 'aim' | 'star' | 'warp';
let glintStep = 0;
export function sfx(kind: Sfx, amount = 1) {
  const c = ensure(); if (!c || !prefs.sfx) return;
  const t = c.currentTime + 0.005;
  switch (kind) {
    case 'launch':
      noise(sfxBus, t, 0.12 + 0.12 * amount, 0.28, 500, 'bandpass', 2400 + 1800 * amount);
      tone(sfxBus, t, 240, 0.06, 0.18, 'triangle', 420 + 300 * amount);
      break;
    case 'stick':
      tone(sfxBus, t, 170, 0.18, 0.1, 'sine', 70);
      noise(sfxBus, t, 0.08, 0.06, 1400, 'lowpass');
      break;
    case 'bounce':
      tone(sfxBus, t, 1900, 0.05, 0.35, 'sine', 1700);
      tone(sfxBus, t, 2860, 0.03, 0.25, 'sine');
      break;
    case 'glint': {
      const sc = [81, 84, 88, 93, 96]; const m = sc[glintStep++ % sc.length];
      pluck(sfxBus, t, mtof(m), 0.09); pluck(sfxBus, t + 0.07, mtof(m + 7), 0.06);
      break;
    }
    case 'die':
      tone(sfxBus, t, 220, 0.18, 0.5, 'sawtooth', 55);
      noise(sfxBus, t, 0.25, 0.45, 900, 'lowpass', 120);
      break;
    case 'win':
      [62, 65, 69, 74, 77, 81].forEach((m, i) => pluck(sfxBus, t + i * 0.08, mtof(m), 0.09));
      tone(sfxBus, t + 0.45, mtof(50), 0.12, 1.4, 'sine');
      break;
    case 'star': pluck(sfxBus, t, mtof(84 + amount * 3), 0.1); break;
    case 'aim': tone(sfxBus, t, 600 + 500 * amount, 0.012, 0.04, 'sine'); break;
    case 'click': pluck(sfxBus, t, mtof(86), 0.05); break;
    case 'warp':
      // a rising shimmer that folds into a low thump
      tone(sfxBus, t, 320, 0.07, 0.22, 'sine', 1900);
      tone(sfxBus, t, 480, 0.04, 0.22, 'triangle', 2850);
      noise(sfxBus, t, 0.06, 0.25, 900, 'bandpass', 6000);
      tone(sfxBus, t + 0.16, 140, 0.12, 0.25, 'sine', 60);
      pluck(sfxBus, t + 0.16, mtof(90), 0.04);
      break;
  }
}

// ---- music: 16th-note grid, 4 bars per phrase ----
let timer = 0, stepN = 0, next = 0;
const BPM = 88;
const S16 = 60 / BPM / 4;
// Dm – Bb – Gm – A (with a lift to F – C on the second pass)
const CHORDS = [[50, 53, 57], [46, 50, 53], [43, 46, 50], [45, 49, 52], [50, 53, 57], [46, 50, 53], [41, 45, 48], [48, 52, 55]];
const ARP = [0, 1, 2, 1, 0, 2, 1, 2, 0, 1, 2, 1, 2, 1, 0, 1];
// The Rift: Bm – G – Em – F#, lifting to D – A on the second pass
const CHORDS_RIFT = [[47, 50, 54], [43, 47, 50], [40, 43, 47], [42, 46, 49], [47, 50, 54], [43, 47, 50], [38, 42, 45], [45, 49, 52]];
const ARP_RIFT = [0, 2, 1, 2, 0, 2, 1, 2, 0, 2, 1, 2, 1, 2, 0, 2];
const LEAD_RIFT = [[78, -1, -1, -1, 76, -1, 74, -1], [74, -1, -1, -1, -1, -1, 71, 74], [71, -1, -1, -1, 74, -1, 73, -1], [73, -1, -1, -1, -1, -1, -1, -1],
  [78, -1, 81, -1, 79, -1, 78, -1], [76, -1, -1, 74, 73, -1, -1, -1], [74, -1, 78, -1, 81, -1, 80, -1], [81, -1, -1, -1, -1, -1, -1, -1]];
let world = 0, wantWorld = 0;
/** Picks the theme for a world; it changes on the next phrase so the music never jumps mid-bar. */
export function setWorldMusic(w: number) { wantWorld = w; }
const LEAD = [[74, -1, -1, -1, 72, -1, 69, -1], [70, -1, -1, -1, -1, -1, 69, 70], [67, -1, -1, -1, 70, -1, 69, -1], [69, -1, -1, -1, -1, -1, -1, -1],
  [74, -1, 77, -1, 76, -1, 74, -1], [72, -1, -1, 70, 69, -1, -1, -1], [69, -1, 72, -1, 77, -1, 76, -1], [76, -1, -1, -1, -1, -1, -1, -1]];

function scheduleStep(t: number, s: number) {
  const bar = Math.floor(s / 16) % 8, pos = s % 16;
  if (pos === 0 && (bar === 0 || bar === 4)) world = wantWorld;
  const rift = world === 1;
  const ch = (rift ? CHORDS_RIFT : CHORDS)[bar];
  const arp = rift ? ARP_RIFT : ARP, lead = rift ? LEAD_RIFT : LEAD;
  const section = Math.floor(s / 128) % 4; // intro, groove, groove + lead, breakdown
  const c = ctx!;
  if (pos === 0) {
    // warm pad: two detuned saws per note through the shared low-pass
    for (const m of ch) for (const det of [-7, 7]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = det;
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.022, t + 0.8); g.gain.linearRampToValueAtTime(0.0001, t + S16 * 16 + 0.3);
      o.connect(g).connect(padFilter); o.start(t); o.stop(t + S16 * 16 + 0.4);
    }
  }
  if (section !== 0 && pos % 2 === 0) tone(musicBus, t, mtof(ch[0] - 12), pos % 4 === 0 ? 0.11 : 0.06, S16 * 1.8, 'triangle');
  if (section !== 3 || bar % 2 === 0) pluck(musicBus, t, mtof(ch[arp[pos]] + 12), section === 0 ? 0.025 : 0.035);
  if (rift && pos % 8 === 4) tone(musicBus, t, mtof(ch[(pos / 4 + bar) % 3] + 36), 0.012, 1.4, 'sine', undefined, 0.01); // glass bells
  if (section === 1 || section === 2) {
    if (pos === 0 || pos === 10) tone(musicBus, t, 110, 0.16, 0.35, 'sine', 42); // low drum
    if (pos === 8) noise(musicBus, t, 0.05, 0.12, 1800); // soft snare-ish
    if (pos % 4 === 2) noise(musicBus, t, 0.015, 0.04, 7000, 'highpass');
  }
  if (section === 2 && pos % 2 === 0) {
    const n = lead[bar][pos / 2];
    if (n > 0) { tone(musicBus, t, mtof(n), 0.035, S16 * 6, 'sine', undefined, 0.04); tone(musicBus, t, mtof(n + 12), 0.008, S16 * 4, 'triangle'); }
  }
}
function startMusic() {
  const c = ctx!;
  next = c.currentTime + 0.1;
  timer = window.setInterval(() => {
    if (c.state !== 'running') return;
    while (next < c.currentTime + 0.3) { scheduleStep(next, stepN++); next += S16; }
  }, 50);
}
document.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  if (document.hidden) ctx.suspend(); else { ctx.resume(); next = ctx.currentTime + 0.1; }
});
