// Banner of Cinders — procedural WebAudio sound. No audio files, no network.
// Every effect is synthesized from oscillators and filtered noise on first user gesture.

let ctx = null;
let muted = false;
let master = null;

export function setMuted(value) {
  muted = value;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}
export function isMuted() { return muted; }

function ensureContext() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(ctx.destination);
  return ctx;
}

function tone(freq, dur, type, vol, slideTo, delay) {
  const ac = ensureContext();
  if (!ac || muted) return;
  const t0 = ac.currentTime + (delay || 0);
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type || 'sine';
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
  gain.gain.setValueAtTime(vol || 0.18, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noise(dur, vol, filterFreq, delay) {
  const ac = ensureContext();
  if (!ac || muted) return;
  const t0 = ac.currentTime + (delay || 0);
  const len = Math.max(1, Math.floor(ac.sampleRate * dur));
  const buffer = ac.createBuffer(1, len, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = filterFreq || 1200;
  const gain = ac.createGain();
  gain.gain.setValueAtTime(vol || 0.2, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(gain).connect(master);
  src.start(t0);
}

export const sfx = {
  select() { tone(660, 0.07, 'triangle', 0.1); },
  move() { noise(0.14, 0.07, 700); tone(220, 0.1, 'sine', 0.05, 180); },
  denied() { tone(160, 0.14, 'square', 0.06, 120); },
  swing() { noise(0.16, 0.16, 2600); },
  hit() { noise(0.12, 0.24, 900); tone(140, 0.14, 'triangle', 0.2, 80); },
  crit() { noise(0.2, 0.3, 3200); tone(880, 0.18, 'sawtooth', 0.1, 440); tone(1320, 0.22, 'triangle', 0.12, 660, 0.05); },
  miss() { noise(0.18, 0.1, 3400); tone(520, 0.14, 'sine', 0.06, 300); },
  bow() { tone(340, 0.1, 'triangle', 0.12, 720); noise(0.1, 0.08, 2800, 0.03); },
  fireball() { noise(0.55, 0.34, 650); tone(90, 0.5, 'sawtooth', 0.16, 45); },
  heal() { tone(523, 0.22, 'sine', 0.12); tone(659, 0.26, 'sine', 0.12, null, 0.1); tone(784, 0.34, 'sine', 0.12, null, 0.2); },
  shield() { tone(392, 0.2, 'triangle', 0.14); tone(523, 0.28, 'triangle', 0.14, null, 0.08); },
  fall() { tone(300, 0.4, 'triangle', 0.16, 70); noise(0.3, 0.14, 500, 0.05); },
  turn() { tone(440, 0.12, 'triangle', 0.1); tone(587, 0.16, 'triangle', 0.1, null, 0.09); },
  enemyTurn() { tone(233, 0.18, 'triangle', 0.12); tone(196, 0.24, 'triangle', 0.12, null, 0.12); },
  victory() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.42, 'triangle', 0.16, null, i * 0.14)); },
  defeat() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.45, 'triangle', 0.14, null, i * 0.17)); },
};
