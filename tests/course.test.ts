import { describe, expect, it } from 'vitest';
import { ACTION, LEVELS, applyVerdict, buildCourse, judge, newTally, poseDeck, SPRINT, stars, TILE, totals, winner, wins, type Obstacle } from '../src/course';
import { POSE_NAMES, zeroPoses, type Sample } from '../src/motion';
const zero = zeroPoses();
const hist = (f: (t: number) => Partial<Sample>): Sample[] => Array.from({ length: 60 }, (_, i) => { const t = 4000 + i * 33; return { t, airborne: false, duck: false, lane: 0 as const, offset: 0, poses: zero, ...f(t) }; });
const ob = (kind: Obstacle['kind'], pose?: 'Y'): Obstacle => ({ id: 0, kind, d: 0, pose });
const NONE = -1e9;

describe('코스', () => {
  it('모든 단계에서 간격이 충분하고 같은 동작이 세 번 연속되지 않는다', () => {
    LEVELS.forEach((lv) => { for (let seed = 0; seed < 40; seed++) {
      const c = buildCourse(lv, 'normal', seed);
      expect(c.obstacles).toHaveLength(lv.count);
      expect(c.length).toBeGreaterThan(c.obstacles.at(-1)!.d);
      c.obstacles.forEach((o, i, a) => {
        if (i) expect((o.d - a[i - 1].d) / c.speed).toBeGreaterThan(1.8);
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
describe('미션 구성', () => {
  it('모든 단계에 뛰기 미션이 있고 5단계는 두 번 나오며, 앞 장애물과 겹치지 않는다', () => {
    LEVELS.forEach((lv, i) => { for (let seed = 0; seed < 30; seed++) {
      const o = buildCourse(lv, 'fast', seed).obstacles, runs = o.filter((v) => v.kind === 'sprint'); expect(runs).toHaveLength(i === 4 ? 2 : 1);
      runs.forEach((v) => expect(v.start! - o[v.id - 1].d).toBeGreaterThan(8));
    } });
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
