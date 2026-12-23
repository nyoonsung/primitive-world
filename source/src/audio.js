// WebAudio로 즉석 합성한 효과음 (외부 파일 없음)
let ctx = null, master = null, fireGain = null, noiseBuf = null, windGain = null;
export let muted = false;

export function initAudio() {
  if (ctx) { ctx.resume?.(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.55 * volume; master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // 모닥불 지글거림 루프
    const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'highpass'; bp.frequency.value = 2400;
    fireGain = ctx.createGain(); fireGain.gain.value = 0;
    src.connect(bp); bp.connect(fireGain); fireGain.connect(master); src.start();
    // 바람
    const w = ctx.createBufferSource(); w.buffer = noiseBuf; w.loop = true; w.playbackRate.value = 0.5;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
    windGain = ctx.createGain(); windGain.gain.value = 0.05;
    w.connect(lp); lp.connect(windGain); windGain.connect(master); w.start();
  } catch (e) { ctx = null; }
}
export let volume = 1;
export function setVolume(v) { volume = v; if (master && !muted) master.gain.value = 0.55 * v; }
export function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.55 * volume; }
export function setAmbience(fire, wind) {
  if (!ctx) return;
  const t = ctx.currentTime;
  fireGain.gain.setTargetAtTime(fire * 0.05 * (0.7 + Math.random() * 0.6), t, 0.05);
  windGain.gain.setTargetAtTime(wind, t, 0.5);
}

function env(g, t, a, d, peak) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
}
function tone(type, f0, f1, dur, vol = 0.3, delay = 0) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  env(g, t, 0.01, dur, vol); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
}
function noise(dur, freq, q, vol = 0.3, type = 'bandpass', delay = 0, f1) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + delay;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = ctx.createGain(); env(g, t, 0.005, dur, vol);
  s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random()); s.stop(t + dur + 0.05);
}

export const sfx = {
  drip: () => { const f = 900 + Math.random() * 900; tone('sine', f, f * 0.55, 0.16, 0.05); tone('sine', f * 0.98, f * 0.5, 0.3, 0.02, 0.16); },
  boing: () => { tone('sine', 180, 620, 0.22, 0.22); tone('triangle', 90, 300, 0.18, 0.18); },
  wisp: () => { [0, 0.07, 0.14, 0.24].forEach((d, i) => tone('sine', [784, 988, 1319, 1568][i], [784, 988, 1319, 1568][i], 0.5, 0.09, d)); },
  chime: (i) => { const f = [392, 523, 587, 784, 659, 880, 784, 1047][i % 8]; tone('sine', f, f, 1.1, 0.05); tone('sine', f * 2.01, f * 2, 0.7, 0.015, 0.02); },
  swing: () => noise(0.18, 900, 1.2, 0.22, 'bandpass', 0, 2600),
  hit: () => { tone('square', 160, 60, 0.12, 0.25); noise(0.1, 600, 1, 0.3); },
  heavy: () => { tone('sawtooth', 110, 40, 0.25, 0.3); noise(0.2, 300, 0.8, 0.4); },
  hurt: () => { tone('sawtooth', 240, 90, 0.22, 0.22); noise(0.15, 500, 1, 0.25); },
  chop: () => { noise(0.08, 1400, 2, 0.35); tone('triangle', 220, 140, 0.08, 0.2); },
  stone: () => { noise(0.06, 3000, 3, 0.3); tone('square', 600, 300, 0.05, 0.12); },
  pick: () => { tone('sine', 660, 990, 0.08, 0.15); },
  craft: () => { tone('triangle', 330, 330, 0.1, 0.2); tone('triangle', 495, 495, 0.12, 0.2, 0.1); tone('triangle', 660, 660, 0.2, 0.2, 0.2); },
  eat: () => { noise(0.07, 800, 2, 0.2); noise(0.07, 700, 2, 0.2, 'bandpass', 0.12); },
  fire: () => { noise(0.4, 500, 0.6, 0.35, 'lowpass', 0, 2000); },
  dodge: () => noise(0.25, 400, 0.8, 0.2, 'lowpass', 0, 1200),
  howl: () => {
    if (!ctx || muted) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(380, t); o.frequency.linearRampToValueAtTime(620, t + 0.6);
    o.frequency.linearRampToValueAtTime(560, t + 1.6); o.frequency.linearRampToValueAtTime(420, t + 2.3);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.12, t + 0.4); g.gain.linearRampToValueAtTime(0.0001, t + 2.4);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 2.5);
  },
  roar: () => { tone('sawtooth', 90, 50, 0.9, 0.35); noise(0.9, 250, 0.7, 0.35, 'lowpass', 0, 120); },
  screech: () => { tone('sawtooth', 1400, 700, 0.5, 0.12); },
  warn: () => { tone('square', 880, 880, 0.08, 0.1); tone('square', 880, 880, 0.08, 0.1, 0.15); },
  level: () => { [0, 0.1, 0.2, 0.32].forEach((d, i) => tone('triangle', [392, 523, 659, 784][i], [392, 523, 659, 784][i], 0.25, 0.18, d)); },
  dawn: () => { [0, 0.25, 0.5].forEach((d, i) => tone('sine', [523, 659, 784][i], [523, 659, 784][i], 0.6, 0.15, d)); },
  drum: (v = 0.4) => { tone('sine', 120, 45, 0.3, v); },
  heart: () => { tone('sine', 70, 40, 0.12, 0.35); tone('sine', 70, 40, 0.12, 0.25, 0.18); },
  death: () => { tone('sawtooth', 200, 40, 1.2, 0.3); },
};
