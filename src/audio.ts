/** 외부 음원 없이 즉석에서 만드는 배경음악과 효과음 */
let ctx: AudioContext | null = null, master: GainNode, timer = 0, step = 0, next = 0, tempo = 132;
export let muted = localStorage.getItem('muted') === '1';
export function unlock() {
  if (!ctx) { ctx = new AudioContext(); master = ctx.createGain(); master.gain.value = muted ? 0 : 0.5; master.connect(ctx.destination); }
  void ctx.resume();
}
export function setMuted(m: boolean) { muted = m; localStorage.setItem('muted', m ? '1' : '0'); if (ctx) master.gain.value = m ? 0 : 0.5; }
function tone(f: number, at: number, len: number, type: OscillatorType, vol: number, to = f) {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, at); o.frequency.exponentialRampToValueAtTime(to, at + len);
  g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.001, at + len);
  o.connect(g).connect(master); o.start(at); o.stop(at + len + 0.02);
}
let noiseBuf: AudioBuffer | null = null;
function noise(at: number, len: number, vol: number, freq: number) {
  if (!ctx) return;
  if (!noiseBuf) { noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf; f.type = 'highpass'; f.frequency.value = freq; g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.001, at + len);
  s.connect(f).connect(g).connect(master); s.start(at); s.stop(at + len);
}
const hz = (n: number) => 440 * 2 ** ((n - 69) / 12);
const ROOT = [48, 55, 57, 53], LEAD = [72, 0, 76, 79, 0, 76, 74, 0, 72, 0, 74, 76, 79, 0, 81, 79];
export function startMusic(bpm: number) {
  stopMusic(); if (!ctx) return;
  tempo = bpm; step = 0; next = ctx.currentTime + 0.05;
  timer = window.setInterval(() => {
    while (ctx && next < ctx.currentTime + 0.15) {
      const s = step % 16, bar = Math.floor(step / 16), r = ROOT[bar % 4], len = 15 / tempo;
      if (s % 4 === 0) tone(150, next, 0.14, 'sine', 0.5, 45);
      if (s % 8 === 4) noise(next, 0.12, 0.16, 1500);
      if (s % 2 === 0) noise(next, 0.03, 0.06, 7000);
      if (s % 4 !== 0) tone(hz(r - 12 + (s % 4 === 2 ? 12 : 0)), next, len * 0.9, 'triangle', 0.22);
      const l = LEAD[(s + (bar % 2) * 5) % 16];
      if (l && bar % 8 > 1) tone(hz(l + [0, 7, -3, 5][bar % 4] - (bar % 4 === 1 ? 12 : 0)), next, len * 1.4, 'square', 0.045);
      next += len; step++;
    }
  }, 40);
}
export function stopMusic() { clearInterval(timer); }
export const sfx = {
  cue() { if (ctx) tone(660, ctx.currentTime, 0.09, 'square', 0.08, 880); },
  perfect(combo: number) { if (!ctx) return; const b = 76 + Math.min(combo, 12), t = ctx.currentTime; [0, 4, 7, 12].forEach((n, i) => tone(hz(b + n), t + i * 0.045, 0.16, 'triangle', 0.25)); },
  good() { if (!ctx) return; const t = ctx.currentTime; tone(hz(76), t, 0.12, 'triangle', 0.22); tone(hz(81), t + 0.07, 0.14, 'triangle', 0.22); },
  miss() { if (!ctx) return; const t = ctx.currentTime; tone(220, t, 0.28, 'sawtooth', 0.14, 70); noise(t, 0.16, 0.2, 400); },
  punch() { if (!ctx) return; const t = ctx.currentTime; tone(190, t, 0.16, 'sine', 0.6, 40); noise(t, 0.1, 0.35, 800); },
  jump() { if (ctx) tone(320, ctx.currentTime, 0.18, 'sine', 0.16, 720); },
  count(last: boolean) { if (ctx) tone(last ? 1046 : 523, ctx.currentTime, last ? 0.4 : 0.14, 'square', 0.12); },
  clear() { if (!ctx) return; const t = ctx.currentTime; [72, 76, 79, 84, 79, 84, 88].forEach((n, i) => tone(hz(n), t + i * 0.1, 0.3, 'triangle', 0.25)); },
};
