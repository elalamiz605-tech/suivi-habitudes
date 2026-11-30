// Sons de concentration (Pro) : ambiances synthétisées avec Web Audio, aucun fichier à charger.
// pluie, vagues, bruit profond, vent. Tout est généré à partir de bruit filtré.
let ctx = null;
let nodes = [];
let current = '';

export const SOUNDS = ['rain', 'waves', 'brown', 'wind'];
export const playing = () => current;
export const supported = () => 'AudioContext' in window || 'webkitAudioContext' in window;

function noise(kind) {
  const len = ctx.sampleRate * 3;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, last = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    if (kind === 'white') d[i] = w;
    else if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
    else { b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0526; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2; }
  }
  const src = ctx.createBufferSource();
  src.buffer = buf; src.loop = true;
  return src;
}

function layer(kind, { type = 'lowpass', freq = 1000, q = 0.7, gain = 0.2, lfo = null } = {}) {
  const src = noise(kind);
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); g.gain.value = gain;
  src.connect(f); f.connect(g); g.connect(master);
  nodes.push(src, f, g);
  if (lfo) {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = lfo.rate;
    const og = ctx.createGain(); og.gain.value = lfo.depth;
    o.connect(og); og.connect(lfo.target === 'freq' ? f.frequency : g.gain);
    o.start(); nodes.push(o, og);
  }
  src.start();
}

let master = null;

export function play(name) {
  stop();
  if (!name || !SOUNDS.includes(name) || !supported()) return;
  ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination); nodes.push(master);
  if (name === 'rain') { layer('white', { type: 'bandpass', freq: 1800, q: 0.4, gain: 0.14 }); layer('brown', { freq: 300, gain: 0.12 }); layer('white', { type: 'highpass', freq: 5000, gain: 0.03, lfo: { rate: 0.9, depth: 0.02 } }); }
  else if (name === 'waves') { layer('brown', { freq: 700, gain: 0.3, lfo: { rate: 0.07, depth: 0.22 } }); layer('pink', { type: 'bandpass', freq: 1200, q: 0.5, gain: 0.05, lfo: { rate: 0.11, depth: 0.04 } }); }
  else if (name === 'brown') { layer('brown', { freq: 400, gain: 0.35 }); }
  else if (name === 'wind') { layer('pink', { type: 'bandpass', freq: 500, q: 0.4, gain: 0.3, lfo: { rate: 0.05, depth: 350, target: 'freq' } }); layer('brown', { freq: 200, gain: 0.1 }); }
  master.gain.linearRampToValueAtTime(1, ctx.currentTime + 1.5);
  current = name;
}

export function stop() {
  for (const n of nodes) { try { n.stop?.(); } catch (_) { /* déjà arrêté */ } try { n.disconnect(); } catch (_) { /* déjà déconnecté */ } }
  nodes = []; master = null; current = '';
}
