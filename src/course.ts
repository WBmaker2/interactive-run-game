/** 코스 생성과 판정·점수. 화면과 무관한 순수 로직입니다. */
import type { Question } from './quiz';
import { POSE_NAMES, type PoseName, type Sample, type Style } from './motion';

export type Action = 'jump' | 'duck' | 'left' | 'right' | 'pose' | 'punch' | 'run' | 'duckL' | 'duckR' | 'quiz' | 'boss';
export type Kind = 'hurdle' | 'spikes' | 'gap' | 'blockL' | 'blockR' | 'face' | 'laser' | 'pose' | 'bot' | 'sprint' | 'lowL' | 'lowR' | 'quiz' | 'boss';
export type Verdict = 'perfect' | 'good' | 'miss';
export interface Obstacle { id: number; kind: Kind; d: number; pose?: PoseName; /** 포즈 좌우 뒤집기 */ flip?: boolean; /** 뛰기·대장 구간의 시작 위치와 구간 안에서 뛴 걸음(때린 펀치) 수 */ start?: number; count?: number; /** 뛰기 구간에서 채울 걸음 수(없으면 SPRINT.perfect) */ goal?: number; /** 대장 로봇을 쓰러뜨리는 데 필요한 펀치 수 */ hp?: number; /** 좌우로 움직이다가 가까이 와서 멈추는 벽 */ move?: boolean; /** 연속 장애물의 첫 번째 / 두 번째 */ chain?: 1 | 2; /** 정답 문의 문제 */ quiz?: Question; verdict?: Verdict }
/** lowL·lowR 은 막힌 쪽 이름입니다. lowL 은 왼쪽이 막혀 오른쪽 아래 구멍으로 지나갑니다. */
export const ACTION: Record<Kind, Action> = {
  hurdle: 'jump', spikes: 'jump', gap: 'jump', blockL: 'right', blockR: 'left', face: 'duck', laser: 'duck', pose: 'pose', bot: 'punch', sprint: 'run', lowL: 'duckR', lowR: 'duckL', quiz: 'quiz', boss: 'boss',
};
/** 뛰기 미션: 정해진 시간 동안 제자리에서 뛴 걸음 수로 판정 */
export const SPRINT = { seconds: 4.5, perfect: 8, good: 4, /** 점프 없이 조용히 할 때 */ quiet: 6 };
export const goalOf = (o: Obstacle) => o.goal ?? SPRINT.perfect;
/** 다리를 쓰는 모양은 팔만 쓰는 모양으로 바꿉니다. */
const ARMS_ONLY: Partial<Record<PoseName, PoseName>> = { STAR: 'SCARECROW', CRANE: 'T', HERO: 'TEAPOT' };
/** 움직임 방식에 맞게 장애물을 바꿉니다. 자리는 그대로라 대결에서 서로 다른 방식으로 해도 같은 때에 만납니다. */
export function adapt(o: Obstacle, style: Style): Obstacle {
  const c = { ...o }; if (style === 'quiet' && c.kind === 'sprint') c.goal = SPRINT.quiet;
  if (style === 'chair') { if (c.kind === 'lowL') c.kind = 'blockL'; else if (c.kind === 'lowR') c.kind = 'blockR'; if (c.pose && ARMS_ONLY[c.pose]) c.pose = ARMS_ONLY[c.pose]; }
  return c;
}
/** 단계 끝의 대장 로봇: 4초 안에 hp 번 때리면 쓰러지고, 절반만 때려도 도망갑니다. 점수는 보통 장애물의 세 배 */
export const BOSS = { seconds: 4, ready: 1.2, weight: 3 };
export interface Level { name: string; sub: string; kinds: Kind[]; fresh: Kind[]; /** 뛰기 미션이 나오는 순서 */ sprints: number[]; /** 연속 장애물이 시작되는 순서 */ chains?: number[]; /** 옆으로 피하는 벽이 움직이는 비율 */ moving?: number; /** 마지막에 나오는 대장 로봇의 hp */ boss?: number; count: number; speed: number; every: number; theme: number }
export const LEVELS: Level[] = [
  { name: '하늘 산책길', sub: '점프하고 옆으로 피해요', kinds: ['hurdle', 'hurdle', 'blockL', 'blockR'], fresh: ['hurdle', 'blockL', 'blockR'], sprints: [5], boss: 4, count: 14, speed: 8, every: 3.0, theme: 0 },
  { name: '와구와구 문', sub: '이빨 문이 나오면 앉아요', kinds: ['hurdle', 'spikes', 'blockL', 'blockR', 'face', 'face'], fresh: ['face', 'spikes'], sprints: [8], boss: 5, count: 17, speed: 8.8, every: 2.8, theme: 1 },
  { name: '포즈 벽 광장', sub: '벽에 뚫린 모양을 만들고, 두 개가 이어지는 장애물도 넘어요', kinds: ['hurdle', 'gap', 'blockL', 'blockR', 'face', 'face', 'pose'], fresh: ['pose', 'gap', 'pose', 'hurdle', 'pose'], sprints: [10], chains: [5, 13, 17], boss: 5, count: 20, speed: 9.4, every: 2.7, theme: 2 },
  { name: '로봇 복싱장', sub: '로봇에 펀치! 구멍 난 벽은 앉은 채로 옆으로 지나가요', kinds: ['hurdle', 'spikes', 'gap', 'blockL', 'blockR', 'face', 'bot', 'pose', 'lowL', 'lowR'], fresh: ['bot', 'lowL', 'bot', 'lowR'], sprints: [11], chains: [7, 14, 20], boss: 6, count: 23, speed: 10, every: 2.4, theme: 3 },
  { name: '우주 레이저', sub: '배운 동작이 모두 나오고, 벽이 움직여요', kinds: ['hurdle', 'spikes', 'gap', 'blockL', 'blockR', 'laser', 'laser', 'bot', 'pose', 'lowL', 'lowR'], fresh: ['laser', 'blockL'], sprints: [7, 18], chains: [4, 11, 15, 23], moving: 0.6, boss: 7, count: 28, speed: 11, every: 2.2, theme: 4 },
];
export type Pace = 'easy' | 'normal' | 'fast';
export const PACE: Record<Pace, number> = { easy: 1.25, normal: 1, fast: 0.82 };
export const TILE = 4;
/** 연속 장애물 두 개 사이의 시간(초) */
export const CHAIN = 1.15;
const PAIRS: [Action, Action][] = [['jump', 'duck'], ['duck', 'jump'], ['left', 'jump'], ['right', 'jump'], ['jump', 'left'], ['jump', 'right'], ['left', 'duck'], ['right', 'duck'], ['duck', 'left'], ['duck', 'right']];
/** 움직이는 벽이 멈춰서 방향을 알려 주는 때(도착 몇 초 전) */
export const SETTLE = 1.3;
/** 움직이는 벽의 위치. 1 = 막을 자리에 멈춤, -1 = 반대쪽 */
export const sway = (o: Obstacle, dist: number, speed: number) => (o.move ? Math.cos((Math.max(0, (o.d - dist) / speed - SETTLE) * Math.PI) / 0.85) : 1);
export const settled = (o: Obstacle, dist: number, speed: number) => !o.move || (o.d - dist) / speed <= SETTLE;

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
  let pairs: [Action, Action][] = [], second: Action | null = null;
  const kindOf = (a: Action) => { const k = level.kinds.filter((v) => ACTION[v] === a && v !== 'gap'); return k[Math.floor(r() * k.length)]; }; // 구멍은 자리가 바닥 조각에 묶여 있어 뺍니다.
  for (let i = 0; i < level.count; i++) {
    let kind: Kind | undefined = level.sprints.includes(i) ? 'sprint' : level.fresh[i];
    const prev = obstacles.slice(-2).map((o) => ACTION[o.kind]);
    let chain: 1 | 2 | undefined;
    if (second) { kind = kindOf(second); second = null; chain = 2; }
    else if (level.chains?.includes(i)) {
      if (!pairs.length) pairs = PAIRS.map((p) => ({ p, o: r() })).sort((a, b) => a.o - b.o).map((v) => v.p);
      const at = Math.max(0, pairs.findIndex(([a]) => !(prev[0] === prev[1] && prev[0] === a))), [pair] = pairs.splice(at, 1);
      kind = kindOf(pair[0]); second = pair[1]; chain = 1;
    }
    if (!kind) {
      // 주머니에서 하나씩 꺼내 써서 모든 동작이 고르게 나오게 합니다.
      if (!bag.length) bag = level.kinds.map((k) => ({ k, o: r() })).sort((a, b) => a.o - b.o).map((x) => x.k);
      const bad = (k: Kind) => prev.length === 2 && prev[0] === prev[1] && prev[0] === ACTION[k];
      const at = Math.max(0, bag.findIndex((k) => !bad(k)));
      kind = (bad(bag[at]) && level.kinds.find((k) => !bad(k))) || bag.splice(at, 1)[0]; // 한 동작만 연습할 때는 이어져도 됩니다.
    }
    const side = kind === 'blockL' || kind === 'blockR', move = side && !chain && !!level.moving && (i < level.fresh.length || r() < level.moving);
    if (i < level.fresh.length && level.moving && side) kind = r() < 0.5 ? 'blockL' : 'blockR';
    if (kind === 'sprint') d += speed * SPRINT.seconds - step * 0.35; // 구간이 끝나는 곳에서 판정
    const at = kind === 'gap' ? Math.round((d - TILE / 2) / TILE) * TILE + TILE / 2 : d; // 구멍은 바닥 조각 한 칸에 맞춤
    obstacles.push({ id: i, kind, d: at, ...(kind === 'pose' ? { pose: pick(), flip: r() < 0.5 } : {}), ...(kind === 'sprint' ? { start: d - speed * SPRINT.seconds, count: 0 } : {}), ...(move ? { move } : {}), ...(chain ? { chain } : {}) });
    d += chain === 1 ? speed * Math.max(1.05, CHAIN * PACE[pace]) : step * (0.92 + r() * 0.2);
  }
  if (level.boss) { // 마지막 장애물을 지나 숨을 고를 틈을 둔 뒤에 나옵니다.
    const start = d + speed * BOSS.ready * 0.5; d = start + speed * BOSS.seconds;
    obstacles.push({ id: obstacles.length, kind: 'boss', d, start, count: 0, hp: level.boss }); d += speed * 1.6; // 쓰러지는 모습까지 보여 줍니다.
  }
  return { obstacles, length: d + speed * 1.2, speed };
}

/** 장애물 통과 시각 tc 전후의 동작 기록으로 판정합니다. 아직 결정할 수 없으면 null. */
export const LATE = 160;
export function judge(o: Obstacle, tc: number, now: number, hist: Sample[], punchAt: number): Verdict | null {
  const within = (a: number, b: number) => hist.filter((s) => s.t >= tc + a && s.t <= tc + b);
  const over = now >= tc + LATE;
  switch (ACTION[o.kind]) {
    case 'jump': {
      if (!over) return null;
      const f = (s: Sample) => s.airborne;
      if (within(-130, 130).some(f)) return 'perfect';
      return within(-420, LATE).some(f) ? 'good' : 'miss';
    }
    case 'duck': case 'duckL': case 'duckR': { // 지나는 순간에 제대로 앉아 있어야 하고, duckL·duckR 은 비켜서 있기도 해야 합니다.
      if (!over) return null;
      const a = ACTION[o.kind], need = a === 'duck' ? null : a === 'duckL' ? -1 : 1, n = (a: number, b: number) => within(a, b).filter((s) => s.low && (need === null || s.lane === need)).length;
      return n(-130, 130) >= 2 ? 'perfect' : n(-220, LATE) >= 2 ? 'good' : 'miss';
    }
    case 'left': case 'right': case 'quiz': {
      if (!over) return null;
      const need = o.quiz ? o.quiz.answer : ACTION[o.kind] === 'left' ? -1 : 1;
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
      const goal = goalOf(o); if ((o.count ?? 0) >= goal) return 'perfect';
      return now >= tc ? ((o.count ?? 0) >= goal / 2 ? 'good' : 'miss') : null;
    }
    case 'boss': {
      if (o.count! >= o.hp!) return 'perfect';
      return now >= tc ? (o.count! >= Math.ceil(o.hp! / 2) ? 'good' : 'miss') : null;
    }
    case 'punch': {
      const dt = punchAt - tc;
      if (dt >= -750 && dt <= LATE) return dt >= -480 ? 'perfect' : 'good';
      return over ? 'miss' : null;
    }
  }
}

/** 놓친 까닭. 알 수 없으면 none */
export type Why = 'early' | 'late' | 'weak' | 'side' | 'wrong' | 'rose' | 'back' | 'hidden' | 'none';
/** 놓친 직후에 부르고, none 이면 잠깐 더 지켜보다가 다시 불러 늦은 동작인지 봅니다. */
export function why(o: Obstacle, tc: number, hist: Sample[], punchAt: number): Why {
  const a = ACTION[o.kind], within = (x: number, y: number) => hist.filter((s) => s.t >= tc + x && s.t <= tc + y), near = within(-330, LATE), later = (f: (s: Sample) => boolean) => within(LATE, LATE + WATCH).some(f);
  if (a === 'run') return 'weak';
  if (a === 'boss') return 'none';
  if (!near.length) return 'hidden';
  const need = a === 'left' || a === 'duckL' ? -1 : a === 'right' || a === 'duckR' ? 1 : 0, sided = (s: Sample) => s.lane === need, at = within(-220, LATE);
  switch (a) {
    case 'jump': return within(-1300, -420).some((s) => s.airborne) ? 'early' : within(-420, LATE).some((s) => s.hop) ? 'weak' : later((s) => s.airborne) ? 'late' : 'none';
    case 'punch': { const dt = punchAt - tc; return dt > -1400 && dt < -750 ? 'early' : dt > LATE && dt <= LATE + WATCH ? 'late' : 'none'; }
    case 'pose': { const p = (s: Sample) => s.poses[o.pose!]; return within(-1400, -650).some((s) => p(s) >= 0.42) ? 'early' : Math.max(0, ...within(-650, LATE).map(p)) >= 0.25 ? 'weak' : later((s) => p(s) >= 0.42) ? 'late' : 'none'; }
    case 'duck': case 'duckL': case 'duckR': {
      if (need && at.some((s) => s.lane === -need)) return 'wrong';
      if (need && at.some((s) => s.low) && !at.some(sided)) return 'side';
      if (within(-1400, -220).some((s) => s.low)) return 'rose';
      if (at.some((s) => s.duck) && !later((s) => s.low)) return 'weak';
      return later((s) => s.low) ? 'late' : need && at.some(sided) ? 'weak' : 'none';
    }
    case 'left': case 'right': {
      if (near.some((s) => s.lane === -need)) return 'wrong';
      if (within(-1400, -160).some(sided)) return 'back';
      return later(sided) ? 'late' : near.some((s) => s.offset * need > 0.22) ? 'side' : 'none';
    }
    default: return 'none';
  }
}
/** 놓친 뒤에 늦은 동작인지 지켜보는 시간(ms) */
export const WATCH = 450;

export interface Tally { score: number; combo: number; best: number; perfect: number; good: number; miss: number }
export const newTally = (): Tally => ({ score: 0, combo: 0, best: 0, perfect: 0, good: 0, miss: 0 });
export function applyVerdict(t: Tally, v: Verdict, run: number, weight = 1): number {
  t[v]++;
  if (v === 'miss') { t.combo = 0; return 0; }
  t.combo++; t.best = Math.max(t.best, t.combo);
  const gain = Math.round((v === 'perfect' ? 100 : 60) * (1 + Math.min(t.combo - 1, 20) * 0.05) * (1 + run * 0.5) * weight);
  t.score += gain;
  return gain;
}
export function stars(t: Tally): number {
  const n = t.perfect + t.good + t.miss;
  const acc = n ? (t.perfect + t.good * 0.7) / n : 0;
  return acc >= 0.88 ? 3 : acc >= 0.6 ? 2 : acc >= 0.25 ? 1 : 0;
}

/** 자동 난이도(혼자 할 때만): 최근 성공률에 따라 달리는 속도를 조금씩 바꿉니다. 장애물 자리는 그대로라 속도가 오르면 장애물 사이 시간도 짧아집니다. */
export const TEMPO = { min: 0.8, max: 1.2, up: 0.02, down: 0.05, window: 6 };
export class Tempo {
  rate = 1;
  private recent: number[] = [];
  note(v: Verdict) {
    const last = this.recent.at(-1);
    this.recent.push(v === 'perfect' ? 1 : v === 'good' ? 0.7 : 0); if (this.recent.length > TEMPO.window) this.recent.shift();
    const n = this.recent.length, acc = this.recent.reduce((a, b) => a + b, 0) / n;
    if (v === 'miss') { if (last === 0 || (n >= 4 && acc < 0.6)) this.rate = Math.max(TEMPO.min, this.rate - TEMPO.down); }
    else if (n >= 4 && acc >= 0.85) this.rate = Math.min(TEMPO.max, this.rate + TEMPO.up);
  }
  /** 다음 단계는 그 자체로 빨라지므로, 바뀐 만큼의 절반만 이어 갑니다. */
  next() { this.rate = 1 + (this.rate - 1) / 2; this.recent = []; }
  /** 다음 장애물 앞에서 쓸 속도 배율. 연속 장애물, 뛰기 구간, 움직이는 벽, 퀴즈는 시간이 빠듯해 더 빨라지지 않게 합니다. */
  at(next?: Obstacle) { return next && (next.chain || next.move || next.kind === 'sprint' || next.kind === 'boss' || next.kind === 'quiz') ? Math.min(1, this.rate) : this.rate; }
}

/** 동작 하나만 골라 천천히 연습하는 짧은 코스 */
export type Drill = 'jump' | 'duck' | 'side' | 'low' | 'pose' | 'punch' | 'run' | 'chain' | 'moving' | 'boss';
export interface Practice { label: string; tip: string; level: Level }
const drill = (label: string, tip: string, kinds: Kind[], theme: number, more: Partial<Level> = {}): Practice => ({ label, tip, level: { name: label, sub: tip, kinds, fresh: [], sprints: [], count: 8, speed: 8, every: 3, theme, ...more } });
export const DRILLS: Record<Drill, Practice> = {
  jump: drill('점프', '장애물이 발 앞에 왔을 때 두 발로 함께 뛰어요', ['hurdle', 'spikes', 'gap'], 0),
  duck: drill('앉기', '지나갈 때까지 엉덩이를 낮추고 있어요', ['face', 'laser'], 1),
  side: drill('옆으로 피하기', '화살표 쪽으로 크게 한 걸음 옮겼다가 가운데로 돌아와요', ['blockL', 'blockR'], 0),
  low: drill('위가 막힌 벽', '아래 구멍 쪽으로 한 걸음 옮긴 뒤 끝까지 앉아요', ['lowL', 'lowR'], 3, { every: 3.4 }),
  pose: drill('모양 만들기', '벽에 뚫린 구멍과 같은 모양을 만들어요', ['pose'], 2),
  punch: drill('펀치', '로봇이 가까이 오면 팔을 앞으로 쭉 뻗어요', ['bot'], 3),
  run: drill('제자리 뛰기', '화살표 길이 끝나기 전에 여덟 걸음을 뛰어요', ['sprint'], 0, { sprints: [0, 1, 2, 3], count: 4 }),
  chain: drill('두 개 연속', '첫 동작을 끝내자마자 바로 다음 동작을 해요', ['hurdle', 'face', 'blockL', 'blockR'], 2, { chains: [0, 2, 4, 6], every: 3.4 }),
  moving: drill('움직이는 벽', '벽이 멈출 때까지 기다렸다가 화살표 쪽으로 피해요', ['blockL', 'blockR'], 4, { moving: 1 }),
  boss: drill('대장 로봇', '대장 로봇이 나오면 양팔을 번갈아 빠르게 뻗어요', ['bot'], 3, { count: 2, boss: 5 }),
};

/** 2인 대결 승패: 0 = 왼쪽 선수, 1 = 오른쪽 선수, null = 무승부 */
export type Winner = 0 | 1 | null;
export type Round = [number, number];
export const winner = ([a, b]: Round): Winner => (a === b ? null : a > b ? 0 : 1);
export const totals = (rounds: Round[]): Round => rounds.reduce<Round>((t, r) => [t[0] + r[0], t[1] + r[1]], [0, 0]);
/** 둘이 협동: 두 사람의 점수를 더해 넘어야 하는 목표. 두 사람 모두 셋 중 둘을 완벽하게 해내면 이르는 점수이고, 한 사람이 더 잘하면 다른 사람 몫을 채울 수 있습니다. */
export function teamGoal(list: Obstacle[]): number {
  const t = newTally(); list.forEach((o, i) => applyVerdict(t, i % 3 === 2 && o.kind !== 'boss' ? 'miss' : 'perfect', 0, o.kind === 'boss' ? BOSS.weight : 1));
  return Math.max(100, Math.round((t.score * 2) / 100) * 100);
}
/** 협동 퀴즈에서 두 사람이 함께 맞혀야 하는 수(열 번 중 일곱 번) */
export const teamQuizGoal = (questions: number) => Math.ceil(questions * 2 * 0.7);
export const wins = (rounds: Round[]): Round => [rounds.filter((r) => winner(r) === 0).length, rounds.filter((r) => winner(r) === 1).length];
