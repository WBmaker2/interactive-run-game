/** 외부 음원 없이 코드로 직접 만든 배경음악(단계별 5곡)과 효과음 */
import { disk } from './disk';
let ctx: AudioContext | null = null, master: GainNode, bus: GainNode | null = null, timer = 0;
export let muted = disk.getItem('muted') === '1';
export function unlock() {
  if (!ctx) { ctx = new AudioContext(); master = ctx.createGain(); master.gain.value = muted ? 0 : 0.55; master.connect(ctx.destination); }
  void ctx.resume();
}
export function setMuted(m: boolean) { muted = m; disk.setItem('muted', m ? '1' : '0'); if (ctx) master.gain.value = m ? 0 : 0.55; }
/** 영어 낱말을 읽는 동안 배경음악만 줄입니다. */
export function duck(on: boolean) { if (ctx && bus) bus.gain.setTargetAtTime(on ? 0.28 : 1.1, ctx.currentTime, 0.06); }
const hz = (n: number) => 440 * 2 ** ((n - 69) / 12);

// ---------- 악기 ----------
type Ctx = BaseAudioContext;
const noises = new WeakMap<Ctx, AudioBuffer>();
function noiseOf(c: Ctx) {
  let b = noises.get(c);
  if (!b) { b = c.createBuffer(1, c.sampleRate * 0.5, c.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; noises.set(c, b); }
  return b;
}
function tone(c: Ctx, out: AudioNode, f: number, at: number, len: number, type: OscillatorType, vol: number, to = f, cutoff = 0, detune = 0) {
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.detune.value = detune; o.frequency.setValueAtTime(f, at); if (to !== f) o.frequency.exponentialRampToValueAtTime(to, at + len);
  g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(vol, at + 0.005); g.gain.exponentialRampToValueAtTime(0.001, at + len);
  if (cutoff) { const l = c.createBiquadFilter(); l.type = 'lowpass'; l.Q.value = 3; l.frequency.setValueAtTime(cutoff, at); l.frequency.exponentialRampToValueAtTime(Math.max(120, cutoff * 0.3), at + len); o.connect(l).connect(g); } else o.connect(g);
  g.connect(out); o.start(at); o.stop(at + len + 0.02);
}
function noise(c: Ctx, out: AudioNode, at: number, len: number, vol: number, freq: number, type: BiquadFilterType = 'highpass') {
  const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = noiseOf(c); f.type = type; f.frequency.value = freq; g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.001, at + len);
  s.connect(f).connect(g).connect(out); s.start(at, Math.random() * 0.2); s.stop(at + len);
}

// ---------- 곡 ----------
/** 16칸 = 한 마디. 드럼은 x 가 치는 곳, 멜로디 숫자는 그 마디 화음 근음에서의 반음 차이, . 은 쉼 */
interface Song { name: string; bpm: number; swing?: number; chords: [number, number[]][]; kick: string; snare: string; hat: string; open: string; bass: string; bassWave: OscillatorType; stab: string; stabWave: OscillatorType; lead: string[]; leadWave: OscillatorType; leadVol: number; oct: number; arp?: boolean }
const MAJ = [0, 4, 7], MIN = [0, 3, 7], M7 = [0, 4, 7, 11], m7 = [0, 3, 7, 10];
export const SONGS: Song[] = [
  { name: '하늘 산책', bpm: 134, chords: [[60, MAJ], [67, MAJ], [57, MIN], [65, MAJ]], // 밝은 팝
    kick: 'x...x...x...x.x.', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', open: '................', bass: '0..0..0.0..0..7.', bassWave: 'triangle', stab: '..x...x...x...x.', stabWave: 'triangle',
    lead: ['7 . 12 . 16 . 12 . 14 . 12 . 7 . . .', '4 . 7 . 12 . . 11 . . 7 . 4 . 2 .', '12 . . 15 . . 12 . 10 . 7 . 10 . 12 .', '7 . 9 . 12 . 9 . 16 . 14 . 12 . . .'], leadWave: 'square', leadVol: 0.055, oct: 12 },
  { name: '와구와구 디스코', bpm: 126, chords: [[62, m7], [55, [0, 4, 7, 10]], [60, M7], [57, m7]], // 옥타브 베이스 디스코
    kick: 'x...x...x...x...', snare: '....x.......x..x', hat: 'x.xxx.xxx.xxx.xx', open: '..x...x...x...x.', bass: '0.c.0.c.0.c.7.c.', bassWave: 'sawtooth', stab: '...x..x....x..x.', stabWave: 'sawtooth',
    lead: ['. . 12 . 10 12 . 7 . . 3 5 7 . . .', '. . 16 . 14 16 . 12 . . 7 10 12 . . .', '7 . . 11 . . 14 . 12 . 11 . 7 . . .', '12 12 . 10 . 7 . 10 . 12 . 15 . 12 . .'], leadWave: 'triangle', leadVol: 0.13, oct: 12 },
  { name: '포즈 카니발', bpm: 138, swing: 0.12, chords: [[57, MIN], [62, MIN], [64, MAJ], [57, MIN]], // 라틴 카니발
    kick: 'x..x..x.x..x..x.', snare: '...x..x....x.x..', hat: 'x.xxx.xxx.xxx.xx', open: '....x.......x...', bass: '0..7..c.0..7..c.', bassWave: 'triangle', stab: 'x.xx.x.xx.xx.x.x', stabWave: 'square',
    lead: ['12 . 12 15 . 12 . 19 . . 15 . 12 . . .', '10 . 7 . 12 . . 7 . 3 . 7 . . . .', '4 . 7 . 10 . 12 . 16 . 12 . 10 . 7 .', '12 . . 12 . . 7 . 3 . 0 . . . . .'], leadWave: 'sawtooth', leadVol: 0.05, oct: 12 },
  { name: '로봇 복싱', bpm: 150, chords: [[52, MIN], [52, MIN], [55, MAJ], [50, MAJ]], // 빠른 록 + 오락실
    kick: 'x.x...x.x.x...x.', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', open: 'x...............', bass: '0000000000007755', bassWave: 'sawtooth', stab: 'x.....x.....x...', stabWave: 'sawtooth',
    lead: ['12 . 12 . 15 . 12 . 10 . 12 . 7 . 10 .', '12 . 12 . 15 . 19 . 17 . 15 . 12 . . .', '7 . 7 . 12 . 7 . 16 . 14 . 12 . 7 .', '4 . 7 . 12 . 14 . 16 14 12 7 4 . . .'], leadWave: 'square', leadVol: 0.06, oct: 24 },
  { name: '우주 레이스', bpm: 142, chords: [[54, MIN], [50, MAJ], [57, MAJ], [52, MAJ]], // 쏟아지는 아르페지오 트랜스
    kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.', open: '..x...x...x...x.', bass: '.000.000.000.00c', bassWave: 'sawtooth', stab: '..x..x..x..x..x.', stabWave: 'sawtooth',
    lead: ['12 . . . 15 . . . 19 . . 17 . . 15 .', '16 . . . 12 . . . 14 . . 12 . . 7 .', '12 . . . 16 . . . 19 . . 16 . . 14 .', '12 . . 14 . . 16 . . 19 . . 24 . . .'], leadWave: 'sawtooth', leadVol: 0.055, oct: 12, arp: true },
];
/** 곡의 한 칸(16분음표)을 예약합니다. */
function playStep(c: Ctx, out: AudioNode, song: Song, step: number, at: number) {
  const s = step % 16, bar = Math.floor(step / 16), sec = Math.floor(bar / 4) % 4, unit = 15 / song.bpm, [root, chord] = song.chords[bar % 4];
  const t = at + (s % 2 ? unit * (song.swing ?? 0) : 0), fill = bar % 8 === 7 && s >= 12, rest = sec === 3; // 네 번째 묶음은 멜로디를 바꿔 지루하지 않게
  if (song.kick[s] === 'x') { tone(c, out, 165, t, 0.16, 'sine', 0.62, 42); noise(c, out, t, 0.012, 0.12, 3000); }
  if (song.snare[s] === 'x' || fill) { noise(c, out, t, 0.13, 0.24, 1600); tone(c, out, 210, t, 0.09, 'triangle', 0.18, 130); }
  if (song.hat[s] === 'x') noise(c, out, t, 0.03, s % 4 === 2 ? 0.09 : 0.055, 8000);
  if (song.open[s] === 'x') noise(c, out, t, 0.12, 0.06, 6500);
  if (bar % 8 === 0 && s === 0) noise(c, out, t, 0.45, 0.16, 5000);
  const b = song.bass[s];
  if (b !== '.') tone(c, out, hz(root - 24 + (b === 'c' ? 12 : Number(b))), t, unit * 1.1, song.bassWave, song.bassWave === 'triangle' ? 0.34 : 0.2, undefined, song.bassWave === 'triangle' ? 0 : 900);
  if (song.stab[s] === 'x') for (const n of chord) tone(c, out, hz(root + n), t, unit * 1.3, song.stabWave, song.stabWave === 'triangle' ? 0.07 : 0.032, undefined, 2600);
  if (song.arp) { const n = chord[(step * 2 + (bar % 2)) % chord.length] + 12 * (1 + (s >> 2) % 2); tone(c, out, hz(root + n), t, unit * 0.9, 'square', 0.03, undefined, 3800); }
  if (bar < 1) return;
  const line = song.lead[rest ? 3 - (bar % 4) : bar % 4].split(' '), n = line[rest ? (s + 4) % 16 : s];
  if (n !== '.') {
    const inKey = rest ? chord[Number(n) % chord.length] + 12 : Number(n), f = hz(root + inKey + song.oct - (root + song.oct > 78 ? 12 : 0));
    for (const d of [-7, 7]) tone(c, out, f, t, unit * 1.8, song.leadWave, song.leadVol * 0.75, undefined, 0, d);
    tone(c, out, f, t + unit * 3, unit * 1.4, song.leadWave, song.leadVol * 0.28); // 메아리
  }
}
function makeBus(c: Ctx, out: AudioNode) { const g = c.createGain(), k = c.createDynamicsCompressor(); g.gain.value = 1.1; k.threshold.value = -16; k.ratio.value = 4; g.connect(k).connect(out); return g; }
export function startMusic(index: number) {
  stopMusic(); if (!ctx) return;
  const c = ctx, song = SONGS[index], out = (bus = makeBus(c, master)); let step = 0, next = c.currentTime + 0.05;
  timer = window.setInterval(() => {
    if (next < c.currentTime - 0.3) next = c.currentTime + 0.05; // 잠깐 멈췄다 돌아오면 밀린 음을 건너뜀
    while (next < c.currentTime + 0.15) { playStep(c, out, song, step++, next); next += 15 / song.bpm; }
  }, 40);
}
export function stopMusic() { clearInterval(timer); if (bus && ctx) { bus.gain.setTargetAtTime(0, ctx.currentTime, 0.04); const b = bus; setTimeout(() => b.disconnect(), 400); } bus = null; }
/** 점검용: 곡을 소리 없이 미리 만들어 봅니다. */
export async function renderSong(index: number, seconds: number) {
  const c = new OfflineAudioContext(1, 22050 * seconds, 22050), out = makeBus(c, c.destination), unit = 15 / SONGS[index].bpm;
  for (let i = 0; i * unit < seconds - 0.5; i++) playStep(c, out, SONGS[index], i, i * unit);
  return (await c.startRendering()).getChannelData(0);
}

// ---------- 효과음 ----------
const T = (f: number, d: number, len: number, type: OscillatorType, vol: number, to = f) => { if (ctx) tone(ctx, master, f, ctx.currentTime + d, len, type, vol, to); };
const N = (len: number, vol: number, freq: number) => { if (ctx) noise(ctx, master, ctx.currentTime, len, vol, freq); };
export const sfx = {
  cue() { T(660, 0, 0.09, 'square', 0.08, 880); },
  step(n: number) { T(hz(67 + n * 2), 0, 0.08, 'triangle', 0.28); },
  perfect(combo: number) { const b = 76 + Math.min(combo, 12); [0, 4, 7, 12].forEach((n, i) => T(hz(b + n), i * 0.045, 0.16, 'triangle', 0.25)); },
  good() { T(hz(76), 0, 0.12, 'triangle', 0.22); T(hz(81), 0.07, 0.14, 'triangle', 0.22); },
  miss() { T(220, 0, 0.28, 'sawtooth', 0.14, 70); N(0.16, 0.2, 400); },
  punch() { T(190, 0, 0.16, 'sine', 0.6, 40); N(0.1, 0.35, 800); },
  boom() { T(150, 0, 0.5, 'sine', 0.7, 30); N(0.5, 0.45, 500); [72, 76, 79, 84].forEach((n, i) => T(hz(n), 0.18 + i * 0.07, 0.25, 'triangle', 0.25)); },
  jump() { T(320, 0, 0.18, 'sine', 0.16, 720); },
  count(last: boolean) { T(last ? 1046 : 523, 0, last ? 0.4 : 0.14, 'square', 0.12); },
  clear() { [72, 76, 79, 84, 79, 84, 88].forEach((n, i) => T(hz(n), i * 0.1, 0.3, 'triangle', 0.25)); },
};
