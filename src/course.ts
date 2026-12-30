/** 코스 생성과 판정·점수. 화면과 무관한 순수 로직입니다. */
import type { PoseName, Sample } from './motion';

export type Action = 'jump' | 'duck' | 'left' | 'right' | 'pose' | 'punch';
export type Kind = 'hurdle' | 'spikes' | 'gap' | 'blockL' | 'blockR' | 'face' | 'laser' | 'pose' | 'bot';
export type Verdict = 'perfect' | 'good' | 'miss';
export interface Obstacle { id: number; kind: Kind; d: number; pose?: PoseName; verdict?: Verdict }
export const ACTION: Record<Kind, Action> = {
  hurdle: 'jump', spikes: 'jump', gap: 'jump', blockL: 'right', blockR: 'left', face: 'duck', laser: 'duck', pose: 'pose', bot: 'punch',
};
export interface Level { name: string; sub: string; kinds: Kind[]; fresh: Kind[]; count: number; speed: number; every: number; theme: number }
export const LEVELS: Level[] = [
  { name: '하늘 산책길', sub: '점프하고 옆으로 피해요', kinds: ['hurdle', 'hurdle', 'blockL', 'blockR'], fresh: ['hurdle', 'blockL', 'blockR'], count: 10, speed: 8, every: 3.6, theme: 0 },
  { name: '와구와구 문', sub: '이빨 문이 나오면 앉아요', kinds: ['hurdle', 'spikes', 'blockL', 'blockR', 'face', 'face'], fresh: ['face', 'spikes'], count: 12, speed: 8.8, every: 3.3, theme: 1 },
  { name: '포즈 벽 광장', sub: '벽에 뚫린 모양대로 팔을 벌려요', kinds: ['hurdle', 'gap', 'blockL', 'blockR', 'face', 'face', 'pose'], fresh: ['pose', 'gap', 'pose'], count: 14, speed: 9.4, every: 3.2, theme: 2 },
  { name: '로봇 복싱장', sub: '로봇 과녁에 펀치를 날려요', kinds: ['hurdle', 'spikes', 'gap', 'blockL', 'blockR', 'face', 'bot', 'pose'], fresh: ['bot', 'bot'], count: 16, speed: 10, every: 2.9, theme: 3 },
  { name: '우주 레이저', sub: '배운 동작이 모두 나와요', kinds: ['hurdle', 'spikes', 'gap', 'blockL', 'blockR', 'laser', 'laser', 'bot', 'pose'], fresh: ['laser'], count: 20, speed: 11, every: 2.6, theme: 4 },
];
export type Pace = 'easy' | 'normal' | 'fast';
export const PACE: Record<Pace, number> = { easy: 1.25, normal: 1, fast: 0.82 };
export const TILE = 4;

export function rng(seed: number) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function buildCourse(level: Level, pace: Pace, seed: number): { obstacles: Obstacle[]; length: number; speed: number } {
  const r = rng(seed), speed = level.speed / Math.sqrt(PACE[pace]);
  const step = level.every * PACE[pace] * speed;
  const names: PoseName[] = ['Y', 'T', 'FLEX', 'DISCO'];
  const obstacles: Obstacle[] = [];
  let bag: Kind[] = [];
  let d = Math.max(30, speed * 4), poseN = Math.floor(r() * 4);
  for (let i = 0; i < level.count; i++) {
    let kind = level.fresh[i];
    if (!kind) {
      const prev = obstacles.slice(-2).map((o) => ACTION[o.kind]);
      // 주머니에서 하나씩 꺼내 써서 모든 동작이 고르게 나오게 합니다.
      if (!bag.length) bag = level.kinds.map((k) => ({ k, o: r() })).sort((a, b) => a.o - b.o).map((x) => x.k);
      const bad = (k: Kind) => prev.length === 2 && prev[0] === prev[1] && prev[0] === ACTION[k];
      const at = Math.max(0, bag.findIndex((k) => !bad(k)));
      kind = bad(bag[at]) ? level.kinds.find((k) => !bad(k))! : bag.splice(at, 1)[0];
    }
    const at = kind === 'gap' ? Math.round((d - TILE / 2) / TILE) * TILE + TILE / 2 : d; // 구멍은 바닥 조각 한 칸에 맞춤
    obstacles.push({ id: i, kind, d: at, ...(kind === 'pose' ? { pose: names[poseN++ % 4] } : {}) });
    d += step * (0.92 + r() * 0.2);
  }
  return { obstacles, length: d + speed * 1.2, speed };
}

/** 장애물 통과 시각 tc 전후의 동작 기록으로 판정합니다. 아직 결정할 수 없으면 null. */
export const LATE = 160;
export function judge(o: Obstacle, tc: number, now: number, hist: Sample[], punchAt: number): Verdict | null {
  const within = (a: number, b: number) => hist.filter((s) => s.t >= tc + a && s.t <= tc + b);
  const over = now >= tc + LATE;
  switch (ACTION[o.kind]) {
    case 'jump': case 'duck': {
      if (!over) return null;
      const f = ACTION[o.kind] === 'jump' ? (s: Sample) => s.airborne : (s: Sample) => s.duck;
      if (within(-130, 130).some(f)) return 'perfect';
      return within(-420, LATE).some(f) ? 'good' : 'miss';
    }
    case 'left': case 'right': {
      if (!over) return null;
      const need = ACTION[o.kind] === 'left' ? -1 : 1;
      const near = within(-160, LATE);
      if (!near.some((s) => s.lane === need)) return 'miss';
      return within(-330, -120).some((s) => s.lane === need) ? 'perfect' : 'good';
    }
    case 'pose': {
      const best = Math.max(0, ...within(-650, LATE).map((s) => s.poses[o.pose!]));
      if (best >= 0.72) return 'perfect';
      return over ? (best >= 0.42 ? 'good' : 'miss') : null;
    }
    case 'punch': {
      const dt = punchAt - tc;
      if (dt >= -750 && dt <= LATE) return dt >= -480 ? 'perfect' : 'good';
      return over ? 'miss' : null;
    }
  }
}

export interface Tally { score: number; combo: number; best: number; perfect: number; good: number; miss: number }
export const newTally = (): Tally => ({ score: 0, combo: 0, best: 0, perfect: 0, good: 0, miss: 0 });
export function applyVerdict(t: Tally, v: Verdict, run: number): number {
  t[v]++;
  if (v === 'miss') { t.combo = 0; return 0; }
  t.combo++; t.best = Math.max(t.best, t.combo);
  const gain = Math.round((v === 'perfect' ? 100 : 60) * (1 + Math.min(t.combo - 1, 20) * 0.05) * (1 + run * 0.5));
  t.score += gain;
  return gain;
}
export function stars(t: Tally): number {
  const n = t.perfect + t.good + t.miss;
  const acc = n ? (t.perfect + t.good * 0.7) / n : 0;
  return acc >= 0.88 ? 3 : acc >= 0.6 ? 2 : acc >= 0.25 ? 1 : 0;
}
