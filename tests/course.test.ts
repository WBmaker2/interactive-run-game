import { describe, expect, it } from 'vitest';
import { ACTION, adapt, BOSS, DRILLS, LEVELS, Tempo, TEMPO, settled, SETTLE, sway, applyVerdict, buildCourse, judge, newTally, poseDeck, SPRINT, stars, teamGoal, teamQuizGoal, TILE, totals, why, winner, wins, type Obstacle } from '../src/course';
import { POSE_NAMES, POSES, zeroPoses, type PoseDef, type Sample } from '../src/motion';
const zero = zeroPoses();
const hist = (f: (t: number) => Partial<Sample>): Sample[] => Array.from({ length: 60 }, (_, i) => { const t = 4000 + i * 33; return { t, airborne: false, duck: false, low: false, lane: 0 as const, offset: 0, poses: zero, ...f(t) }; });
const ob = (kind: Obstacle['kind'], pose?: 'Y'): Obstacle => ({ id: 0, kind, d: 0, pose });
const NONE = -1e9;

describe('코스', () => {
  it('모든 단계에서 간격이 충분하고 같은 동작이 세 번 연속되지 않는다', () => {
    LEVELS.forEach((lv) => { for (let seed = 0; seed < 40; seed++) {
      const c = buildCourse(lv, 'normal', seed);
      expect(c.obstacles).toHaveLength(lv.count + 1); expect(c.obstacles.at(-1)!.kind).toBe('boss');
      expect(c.length).toBeGreaterThan(c.obstacles.at(-1)!.d);
      c.obstacles.forEach((o, i, a) => {
        if (i) expect((o.d - a[i - 1].d) / c.speed).toBeGreaterThan(o.chain === 2 ? 1 : 1.6);
        if (o.kind === 'gap') expect((o.d - TILE / 2) % TILE).toBeCloseTo(0);
        if (o.kind === 'pose') expect(o.pose).toBeTruthy();
        if (i > 1 && i >= lv.fresh.length) expect(new Set([a[i - 2], a[i - 1], o].map((x) => ACTION[x.kind])).size).toBeGreaterThan(1);
      });
    } });
  });
});
describe('판정', () => {
  const tc = 5000;
  it('점프: 정확 / 조금 이름 / 안 함 / 아직', () => {
    const at = (a: number, b: number) => hist((t) => ({ airborne: t >= a && t <= b }));
    expect(judge(ob('hurdle'), tc, tc + 200, at(4900, 5300), NONE)).toBe('perfect');
    expect(judge(ob('hurdle'), tc, tc + 200, at(4600, 4800), NONE)).toBe('good');
    expect(judge(ob('hurdle'), tc, tc + 200, at(4200, 4400), NONE)).toBe('miss');
    expect(judge(ob('hurdle'), tc, tc + 50, at(4900, 5300), NONE)).toBeNull();
  });
  it('이빨 문과 레이저는 지나는 순간에 제대로 앉아 있어야 한다', () => { // 2026-12-31 사용자 요청
    for (const k of ['face', 'laser'] as const) {
      const j = (low: boolean, end = 9e9) => judge(ob(k), tc, tc + 200, hist((t) => (t < end ? { duck: true, low } : {})), NONE);
      expect(j(true)).toBe('perfect'); expect(j(false)).toBe('miss'); expect(j(true, 4850)).toBe('good'); expect(j(true, 4650)).toBe('miss');
    }
  });
  it('앉기에 점프하면 실패', () => expect(judge(ob('face'), tc, tc + 200, hist(() => ({ airborne: true })), NONE)).toBe('miss'));
  it('옆으로 피하기는 방향을 구분한다', () => {
    const h = hist(() => ({ lane: 1 }));
    expect(judge(ob('blockL'), tc, tc + 200, h, NONE)).toBe('perfect');
    expect(judge(ob('blockR'), tc, tc + 200, h, NONE)).toBe('miss');
    expect(judge(ob('blockL'), tc, tc + 200, hist((t) => ({ lane: t > 4950 ? 1 : 0 })), NONE)).toBe('good');
  });
  it('펀치와 포즈는 미리 성공할 수 있다', () => {
    expect(judge(ob('bot'), tc, tc - 300, [], tc - 300)).toBe('perfect');
    expect(judge(ob('bot'), tc, tc + 200, [], tc - 1500)).toBe('miss');
    expect(judge(ob('pose', 'Y'), tc, tc - 100, hist((t) => ({ poses: { ...zero, Y: t < 4900 ? 0.9 : 0 } })), NONE)).toBe('perfect');
  });
  it('콤보와 달리기 보너스, 별점', () => {
    const t = newTally();
    expect(applyVerdict(t, 'perfect', 0)).toBe(100);
    expect(applyVerdict(t, 'perfect', 1)).toBe(158);
    expect(applyVerdict(t, 'miss', 1)).toBe(0);
    expect(t).toMatchObject({ combo: 0, best: 2, miss: 1 });
    expect(stars({ ...newTally(), perfect: 10 })).toBe(3);
    expect(stars({ ...newTally(), miss: 10 })).toBe(0);
  });
  it('뛰기 미션은 구간 안의 걸음 수로 판정한다', () => {
    const run = (count: number): Obstacle => ({ id: 0, kind: 'sprint', d: 50, start: 10, count });
    expect(judge(run(SPRINT.perfect), tc, tc - 1000, [], NONE)).toBe('perfect');
    expect(judge(run(5), tc, tc - 1000, [], NONE)).toBeNull();
    expect(judge(run(5), tc, tc, [], NONE)).toBe('good'); expect(judge(run(1), tc, tc, [], NONE)).toBe('miss');
  });
});
describe('대장 로봇', () => {
  const b = (count: number, hp = 5): Obstacle => ({ id: 0, kind: 'boss', d: 50, start: 10, count, hp });
  it('정해진 횟수를 때리면 바로 쓰러지고, 시간이 끝나면 절반을 기준으로 나눈다', () => {
    expect(judge(b(5), 5000, 3000, [], NONE)).toBe('perfect'); expect(judge(b(4), 5000, 4999, [], NONE)).toBeNull();
    expect(judge(b(3), 5000, 5000, [], NONE)).toBe('good'); expect(judge(b(2), 5000, 5000, [], NONE)).toBe('miss'); expect(applyVerdict(newTally(), 'perfect', 0, BOSS.weight)).toBe(300);
  });
  it('마지막 장애물 뒤에 준비할 시간을 두고 나오며, 쓰러지는 모습을 볼 시간이 있다', () => {
    for (const lv of LEVELS) for (const pace of ['easy', 'normal', 'fast'] as const) for (let seed = 0; seed < 30; seed++) {
      const c = buildCourse(lv, pace, seed), x = c.obstacles.at(-1)!, prev = c.obstacles.at(-2)!; expect(x.id).toBe(c.obstacles.length - 1); expect(x.hp).toBe(lv.boss);
      expect((x.start! - prev.d) / c.speed).toBeGreaterThan(1.8); expect((x.d - x.start!) / c.speed).toBeCloseTo(BOSS.seconds); expect((c.length - x.d) / c.speed).toBeGreaterThan(2);
    }
  });
});
describe('미션 구성', () => {
  it('모든 단계에 뛰기 미션이 있고 5단계는 두 번 나오며, 앞 장애물과 겹치지 않는다', () => {
    LEVELS.forEach((lv, i) => { for (let seed = 0; seed < 30; seed++) {
      const o = buildCourse(lv, 'fast', seed).obstacles, runs = o.filter((v) => v.kind === 'sprint'); expect(runs).toHaveLength(i === 4 ? 2 : 1);
      runs.forEach((v) => expect(v.start! - o[v.id - 1].d).toBeGreaterThan(8));
    } });
  });
  it('단계가 오를수록 장애물이 많아지고, 새 장애물은 3·4·5단계부터 차례로 나온다', () => {
    expect(LEVELS.map((l) => l.count)).toEqual([14, 17, 20, 23, 28]);
    LEVELS.forEach((lv, i) => { for (const pace of ['easy', 'normal', 'fast'] as const) for (let seed = 0; seed < 40; seed++) {
      const { obstacles: o, speed } = buildCourse(lv, pace, seed), has = (f: (v: Obstacle) => unknown) => o.some(f);
      expect(has((v) => v.chain)).toBe(i >= 2); expect(has((v) => v.kind === 'lowL' || v.kind === 'lowR')).toBe(i >= 3); expect(has((v) => v.move)).toBe(i === 4);
      expect(o.filter((v) => v.chain === 1)).toHaveLength(lv.chains?.length ?? 0);
      o.forEach((v, n) => { expect(ACTION[v.kind]).toBeTruthy(); if (v.chain === 1) { const w = o[n + 1], s = (w.d - v.d) / speed; expect(w.chain).toBe(2); expect(ACTION[w.kind]).not.toBe(ACTION[v.kind]); expect(s).toBeGreaterThan(1); expect(s).toBeLessThan(1.5); } if (v.move) expect(v.kind).toMatch(/^block/); });
    } });
  });
  it('움직이는 벽은 도착 전에 멈춰 피할 시간을 준다', () => {
    const w: Obstacle = { id: 0, kind: 'blockL', d: 100, move: true }, at = (s: number) => sway(w, 100 - s * 10, 10);
    for (const s of [0, 0.6, SETTLE]) expect(at(s)).toBeCloseTo(1); expect(Math.min(...Array.from({ length: 40 }, (_, i) => at(SETTLE + i * 0.05)))).toBeLessThan(-0.95);
    expect(settled(w, 100 - (SETTLE + 0.1) * 10, 10)).toBe(false); expect(settled({ ...w, move: false }, 0, 10)).toBe(true);
  });
  it('앉아서 옆으로는 두 동작을 함께 해야 한다', () => {
    const sit = { duck: true, low: true }, j = (s: Partial<Sample>) => judge(ob('lowL'), 5000, 5200, hist(() => s), NONE);
    expect(j({ ...sit, lane: 1 })).toBe('perfect'); expect(j({ ...sit, lane: -1 })).toBe('miss'); expect(j(sit)).toBe('miss');
    expect(j({ duck: true, lane: 1 })).toBe('miss'); // 무릎만 살짝 굽힘 (2026-12-31 사용자가 겪은 문제)
    const until = (end: number) => judge(ob('lowL'), 5000, 5200, hist((t) => ({ lane: 1, ...(t < end ? sit : {}) })), NONE);
    expect(until(4650)).toBe('miss'); expect(until(4850)).toBe('good'); expect(until(5100)).toBe('perfect'); // 벽에 닿기 전에 일어서면 실패
 expect(j({ lane: 1 })).toBe('miss');
  });
  it('신체 모양은 모두 한 번씩 나오기 전에는 되풀이되지 않는다', () => {
    const next = poseDeck(), a = POSE_NAMES.map(next); expect(new Set(a).size).toBe(POSE_NAMES.length); expect(next()).not.toBe(a.at(-1));
    expect(POSE_NAMES.length).toBeGreaterThanOrEqual(12);
  });
});

describe('2인 대결', () => {
  it('단계 승패와 총점 승패를 따로 가린다 (이긴 단계가 적어도 총점이 높으면 이긴다)', () => {
    const rounds: [number, number][] = [[500, 400], [500, 400], [500, 400], [0, 900], [300, 300]];
    expect(rounds.map(winner)).toEqual([0, 0, 0, 1, null]); expect(wins(rounds)).toEqual([3, 1]);
    expect(totals(rounds)).toEqual([1800, 2400]); expect(winner(totals(rounds))).toBe(1);
  });
});

describe('자동 난이도', () => {
  const run = (v: ('perfect' | 'good' | 'miss')[], t = new Tempo()) => { v.forEach((x) => t.note(x)); return t; };
  it('잘하면 조금씩 빨라지고, 연달아 놓치면 느려지며, 정해진 범위를 넘지 않는다', () => {
    expect(run(['perfect', 'perfect', 'perfect']).rate).toBe(1); expect(run(Array(6).fill('perfect')).rate).toBeCloseTo(1.06);
    expect(run(['miss']).rate).toBe(1); expect(run(['miss', 'miss']).rate).toBeCloseTo(0.95);
    expect(run(Array(99).fill('perfect')).rate).toBe(TEMPO.max); expect(run(Array(99).fill('miss')).rate).toBe(TEMPO.min);
    expect(run(['perfect', 'miss', 'perfect', 'perfect', 'miss', 'perfect', 'perfect']).rate).toBe(1); // 적당히 어려우면 그대로
  });
  it('다음 단계에는 절반만 이어 가고, 빠듯한 장애물 앞에서는 더 빨라지지 않는다', () => {
    const t = run(Array(99).fill('perfect')), o = ob('hurdle'); expect(t.at(o)).toBe(TEMPO.max);
    for (const x of [{ ...o, chain: 1 as const }, { ...o, chain: 2 as const }, { ...o, move: true }, ob('sprint'), ob('boss')]) expect(t.at(x)).toBe(1);
    t.next(); expect(t.rate).toBeCloseTo(1.1); const s = run(Array(99).fill('miss')); expect(s.at({ ...o, chain: 1 })).toBe(TEMPO.min);
  });
});
describe('동작 연습', () => {
  it('고른 동작만 나오는 코스를 만든다', () => {
    for (const d of Object.values(DRILLS)) for (const pace of ['easy', 'normal', 'fast'] as const) for (let seed = 0; seed < 30; seed++) {
      const { obstacles: o, speed } = buildCourse(d.level, pace, seed); expect(o).toHaveLength(d.level.count + (d.level.boss ? 1 : 0));
      o.forEach((v, i) => { if (v.kind !== 'boss') expect(d.level.kinds).toContain(v.kind); if (i) expect(((v.start ?? v.d) - o[i - 1].d) / speed).toBeGreaterThan(1); });
    }
    const c = (k: keyof typeof DRILLS) => buildCourse(DRILLS[k].level, 'normal', 3).obstacles;
    expect(c('chain').every((v) => v.chain)).toBe(true); expect(c('moving').every((v) => v.move)).toBe(true);
  });
});
describe('놓친 까닭', () => {
  const tc = 5000, late = (f: (t: number) => Partial<Sample>) => hist(f); // 4000~5950ms
  const w = (k: Obstacle['kind'], f: (t: number) => Partial<Sample>, punch = NONE) => why(ob(k, k === 'pose' ? 'Y' : undefined), tc, late(f), punch);
  const on = (a: number, b: number, s: Partial<Sample>) => (t: number) => (t >= a && t <= b ? s : {});
  it('점프', () => {
    expect(w('hurdle', on(4200, 4400, { airborne: true }))).toBe('early'); expect(w('hurdle', on(5250, 5500, { airborne: true }))).toBe('late');
    expect(w('hurdle', on(4900, 5000, { hop: true }))).toBe('weak'); expect(w('hurdle', () => ({}))).toBe('none');
  });
  it('앉기', () => {
    expect(w('face', on(4700, 5300, { duck: true }))).toBe('weak'); expect(w('face', on(4300, 4600, { duck: true, low: true }))).toBe('rose'); expect(w('face', on(5300, 5600, { duck: true, low: true }))).toBe('late');
    expect(w('lowL', on(4500, 5400, { duck: true, low: true }))).toBe('side'); expect(w('lowL', on(4500, 5400, { lane: -1 }))).toBe('wrong'); expect(w('lowL', on(4500, 5400, { lane: 1 }))).toBe('weak');
  });
  it('옆으로, 펀치, 모양, 화면 밖', () => {
    expect(w('blockL', on(4500, 5400, { lane: -1 }))).toBe('wrong'); expect(w('blockL', on(4500, 5400, { offset: 0.4 }))).toBe('side'); expect(w('blockL', on(4200, 4500, { lane: 1 }))).toBe('back'); expect(w('blockL', on(5250, 5500, { lane: 1, offset: 1 }))).toBe('late');
    expect(w('bot', () => ({}), 4000)).toBe('early'); expect(w('bot', () => ({}), 5300)).toBe('late'); expect(w('bot', () => ({}))).toBe('none');
    expect(w('pose', on(4500, 5400, { poses: { ...zero, Y: 0.3 } }))).toBe('weak'); expect(why(ob('hurdle'), tc, [], NONE)).toBe('hidden');
  });
});
describe('움직임 방식', () => {
  it('앉아서 하면 다리를 쓰는 장애물이 바뀌고 자리는 그대로다', () => {
    for (let seed = 0; seed < 30; seed++) LEVELS.forEach((lv) => buildCourse(lv, 'normal', seed).obstacles.forEach((o) => {
      const c = adapt(o, 'chair'); expect(c.d).toBe(o.d); expect(['duckL', 'duckR']).not.toContain(ACTION[c.kind]); if (c.pose) expect((POSES[c.pose] as PoseDef).legs).toBeUndefined();
      expect(adapt(o, 'full')).toEqual(o);
    }));
    const run = adapt({ id: 0, kind: 'sprint', d: 0, count: 3 }, 'quiet'); expect(judge(run, 5000, 5000, [], NONE)).toBe('good'); expect(judge({ ...run, count: 6 }, 5000, 4000, [], NONE)).toBe('perfect');
  });
});
describe('둘이 협동', () => {
  const run = (list: Obstacle[], hit: (i: number) => boolean) => { const t = newTally(); list.forEach((o, i) => applyVerdict(t, hit(i) ? 'perfect' : 'miss', 0, o.kind === 'boss' ? BOSS.weight : 1)); return t.score; };
  it('목표는 가만히 있으면 못 이루고, 한 사람이 서툴러도 짝이 잘하면 이룬다', () => {
    LEVELS.forEach((lv) => { for (let seed = 0; seed < 10; seed++) { const list = buildCourse(lv, 'normal', seed).obstacles, g = teamGoal(list), all = run(list, () => true), half = run(list, (i) => i % 2 === 0);
      expect(g % 100).toBe(0); expect(all * 2).toBeGreaterThan(g * 1.4); expect(all + half).toBeGreaterThan(g); expect(half * 2).toBeLessThan(g * 1.05); expect(g).toBeGreaterThan(0); } });
    expect(teamQuizGoal(10)).toBe(14); expect(teamQuizGoal(2)).toBe(3);
  });
});
