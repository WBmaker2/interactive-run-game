/** 코스 생성과 판정·점수. 화면과 무관한 순수 로직입니다. */
import { POSE_NAMES, type PoseName, type Sample } from './motion';

export type Action = 'jump' | 'duck' | 'left' | 'right' | 'pose' | 'punch' | 'run';
export type Kind = 'hurdle' | 'spikes' | 'gap' | 'blockL' | 'blockR' | 'face' | 'laser' | 'pose' | 'bot' | 'sprint';
export type Verdict = 'perfect' | 'good' | 'miss';
export interface Obstacle { id: number; kind: Kind; d: number; pose?: PoseName; /** 포즈 좌우 뒤집기 */ flip?: boolean; /** 뛰기 구간의 시작 위치와 구간 안에서 뛴 걸음 수 */ start?: number; count?: number; verdict?: Verdict }
export const ACTION: Record<Kind, Action> = {
  hurdle: 'jump', spikes: 'jump', gap: 'jump', blockL: 'right', blockR: 'left', face: 'duck', laser: 'duck', pose: 'pose', bot: 'punch', sprint: 'run',
};
/** 뛰기 미션: 정해진 시간 동안 제자리에서 뛴 걸음 수로 판정 */
export const SPRINT = { seconds: 4.5, perfect: 8, good: 4 };
export interface Level { name: string; sub: string; kinds: Kind[]; fresh: Kind[]; /** 뛰기 미션이 나오는 순서 */ sprints: number[]; count: number; speed: number; every: number; theme: number }
export const LEVELS: Level[] = [
  { name: '하늘 산책길', sub: '점프하고 옆으로 피해요', kinds: ['hurdle', 'hurdle', 'blockL', 'blockR'], fresh: ['hurdle', 'blockL', 'blockR'], sprints: [4], count: 10, speed: 8, every: 3.6, theme: 0 },
  { name: '와구와구 문', sub: '이빨 문이 나오면 앉아요', kinds: ['hurdle', 'spikes', 'blockL', 'blockR', 'face', 'face'], fresh: ['face', 'spikes'], sprints: [6], count: 12, speed: 8.8, every: 3.3, theme: 1 },
  { name: '포즈 벽 광장', sub: '벽에 뚫린 모양대로 팔을 벌려요', kinds: ['hurdle', 'gap', 'blockL', 'blockR', 'face', 'face', 'pose'], fresh: ['pose', 'gap', 'pose', 'hurdle', 'pose'], sprints: [7], count: 14, speed: 9.4, every: 3.2, theme: 2 },
  { name: '로봇 복싱장', sub: '로봇 과녁에 펀치를 날려요', kinds: ['hurdle', 'spikes', 'gap', 'blockL', 'blockR', 'face', 'bot', 'pose'], fresh: ['bot', 'bot'], sprints: [8], count: 16, speed: 10, every: 2.9, theme: 3 },
  { name: '우주 레이저', sub: '배운 동작이 모두 나와요', kinds: ['hurdle', 'spikes', 'gap', 'blockL', 'blockR', 'laser', 'laser', 'bot', 'pose'], fresh: ['laser'], sprints: [5, 13], count: 20, speed: 11, every: 2.6, theme: 4 },
];
export type Pace = 'easy' | 'normal' | 'fast';
export const PACE: Record<Pace, number> = { easy: 1.25, normal: 1, fast: 0.82 };
export const TILE = 4;

export function rng(seed: number) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** 모든 신체 모양을 섞어 한 번씩 다 쓴 뒤에 다시 섞는 카드 뭉치. 단계를 넘어가도 이어집니다. */
export function poseDeck(r: () => number = Math.random) {
  let deck: PoseName[] = [], last: PoseName | null = null;
  return (): PoseName => {
    if (!deck.length) {
      deck = POSE_NAMES.map((n) => ({ n, o: r() })).sort((a, b) => a.o - b.o).map((v) => v.n);
      if (deck[0] === last) deck.push(deck.shift()!);
    }
    return (last = deck.shift()!);
  };
}

export function buildCourse(level: Level, pace: Pace, seed: number, nextPose?: () => PoseName): { obstacles: Obstacle[]; length: number; speed: number } {
  const r = rng(seed), speed = level.speed / Math.sqrt(PACE[pace]);
  const step = level.every * PACE[pace] * speed;
  const obstacles: Obstacle[] = [];
  let bag: Kind[] = [];
  let d = Math.max(30, speed * 4);
  const pick = nextPose ?? poseDeck(r);
  for (let i = 0; i < level.count; i++) {
    let kind: Kind | undefined = level.sprints.includes(i) ? 'sprint' : level.fresh[i];
    if (!kind) {
      const prev = obstacles.slice(-2).map((o) => ACTION[o.kind]);
      // 주머니에서 하나씩 꺼내 써서 모든 동작이 고르게 나오게 합니다.
      if (!bag.length) bag = level.kinds.map((k) => ({ k, o: r() })).sort((a, b) => a.o - b.o).map((x) => x.k);
      const bad = (k: Kind) => prev.length === 2 && prev[0] === prev[1] && prev[0] === ACTION[k];
      const at = Math.max(0, bag.findIndex((k) => !bad(k)));
      kind = bad(bag[at]) ? level.kinds.find((k) => !bad(k))! : bag.splice(at, 1)[0];
    }
    if (kind === 'sprint') d += speed * SPRINT.seconds - step * 0.35; // 구간이 끝나는 곳에서 판정
    const at = kind === 'gap' ? Math.round((d - TILE / 2) / TILE) * TILE + TILE / 2 : d; // 구멍은 바닥 조각 한 칸에 맞춤
    obstacles.push({ id: i, kind, d: at, ...(kind === 'pose' ? { pose: pick(), flip: r() < 0.5 } : {}), ...(kind === 'sprint' ? { start: d - speed * SPRINT.seconds, count: 0 } : {}) });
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
    case 'run': {
      if ((o.count ?? 0) >= SPRINT.perfect) return 'perfect';
      return now >= tc ? ((o.count ?? 0) >= SPRINT.good ? 'good' : 'miss') : null;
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

/** 2인 대결 승패: 0 = 왼쪽 선수, 1 = 오른쪽 선수, null = 무승부 */
export type Winner = 0 | 1 | null;
export type Round = [number, number];
export const winner = ([a, b]: Round): Winner => (a === b ? null : a > b ? 0 : 1);
export const totals = (rounds: Round[]): Round => rounds.reduce<Round>((t, r) => [t[0] + r[0], t[1] + r[1]], [0, 0]);
export const wins = (rounds: Round[]): Round => [rounds.filter((r) => winner(r) === 0).length, rounds.filter((r) => winner(r) === 1).length];
