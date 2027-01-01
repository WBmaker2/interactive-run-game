import { describe, expect, it } from 'vitest';
import { buildCourse } from '../src/course';
import { classLevel, deal, finish, makeGroups, MAX, newClass, nextTurn, parseClass, parseNames, restart, SIZE, standings, started, uneven, type Size } from '../src/klass';
import { makeQuestions, packQuestions } from '../src/quiz';
const M = { jumps: 1, squats: 2, steps: 3, punches: 4 };
const make = (...g: string[][]) => newClass(makeGroups(g.map((members) => ({ name: '', members }))).groups);

describe('수업용 모드', () => {
  it('학생마다 고른 움직임 방식을 기억하고, 모르는 값은 버린다', () => {
    const k = make(['가', '나', '다']); k.groups[0].members[0].style = 'chair'; const raw = JSON.parse(JSON.stringify(k)); raw.groups[0].members[1].style = 'fly';
    const back = parseClass(JSON.stringify(raw))!; expect(back.groups[0].members.map((m) => m.style)).toEqual(['chair', undefined, undefined]);
    restart(back); expect(makeGroups([{ name: '', members: ['나', '가'] }], back.groups).groups[0].members.map((m) => m.style)).toEqual([undefined, 'chair']);
  });
  it('이름을 쉼표, 줄바꿈, 표에서 읽고 모둠에 고르게 나눈다', () => {
    expect(parseNames(' 가, 나\n다\t라\r\n\n,마 ')).toEqual(['가', '나', '다', '라', '마']); expect([...parseNames('가'.repeat(30))[0]]).toHaveLength(MAX.name);
    expect(deal(['1', '2', '3', '4', '5'], 2)).toEqual([['1', '3', '5'], ['2', '4']]);
  });
  it('모둠이 돌아가며 한 명씩 뛰고, 건너뛴 사람은 빠진다', () => {
    const k = make(['a', 'b', 'c'], ['d']), order: string[] = []; k.groups[0].members[1].skip = true;
    for (let t = nextTurn(k); t; t = nextTurn(k)) { order.push(k.groups[t[0]].members[t[1]].name); finish(k, t, 100, M); }
    expect(order).toEqual(['a', 'd', 'c']); expect(k.moves).toEqual({ jumps: 3, squats: 6, steps: 9, punches: 12 }); expect(started(k)).toBe(true);
    restart(k); expect(started(k)).toBe(false); expect(nextTurn(k)).toEqual([0, 0]); expect(nextTurn(k, [0, 0])).toEqual([1, 0]); expect(k.groups[0].members[1].skip).toBe(false);
  });
  it('인원이 다르면 한 사람 평균으로, 같으면 합계와 같은 순서로 순위를 매기고 동점은 같은 등수다', () => {
    const k = make(['a', 'b', 'c'], ['d', 'e'], ['f', 'g']); [[0, 0, 100], [0, 1, 100], [0, 2, 100], [1, 0, 150], [1, 1, 130], [2, 0, 100], [2, 1, 180]].forEach(([g, m, s]) => finish(k, [g, m], s, M));
    const s = standings(k); expect(s.map((v) => [v.name, v.sum, v.avg, v.rank])).toEqual([['2모둠', 280, 140, 1], ['3모둠', 280, 140, 1], ['1모둠', 300, 100, 3]]); expect(uneven(s)).toBe(true);
    expect(standings(make(['a'], ['b'])).map((v) => v.rank)).toEqual([1, 1]);
  });
  it('명단을 고쳐도 같은 이름의 점수는 남고, 잘못된 명단은 알려 준다', () => {
    const k = make(['a', 'a', 'b'], ['c']); finish(k, [0, 0], 70, M);
    const { groups } = makeGroups([{ name: '해', members: ['b', 'a', 'a', 'z'] }, { name: '', members: [] }], k.groups); expect(groups).toHaveLength(1); expect(groups[0].name).toBe('해'); expect(groups[0].members.map((m) => m.score)).toEqual([null, 70, null, null]);
    expect(makeGroups([{ name: '', members: [] }]).problem).toContain('한 명 이상'); expect(makeGroups([{ name: '', members: Array(11).fill('a') }]).problem).toContain('11명'); expect(makeGroups(Array(7).fill({ name: '', members: ['a'] })).problem).toContain('6개');
  });
  it('저장한 것을 그대로 읽고, 깨진 것은 버린다', () => {
    const k = make(['a', 'b'], ['c']); finish(k, [0, 0], 0, M); k.groups[1].members[0].skip = true; k.activity = { stage: 2, subject: null, pack: { title: 't', items: [{ q: '1', a: '2', x: '3' }, { q: '4', a: '5', x: '' }] }, size: 'normal' };
    expect(parseClass(JSON.stringify(k))).toEqual(k); for (const bad of [null, '', '{', '[]', '{"groups":3}', '{"groups":[]}', '{"groups":[{"name":"a"}]}', '{"groups":[{"members":[{"name":""}]}]}']) expect(parseClass(bad)).toBeNull();
    expect(parseClass('{"groups":[{"members":[{"name":"a","score":"9"}]}],"activity":{"stage":99,"subject":"x"}}')).toMatchObject({ groups: [{ name: '1모둠', members: [{ score: null }] }], activity: { stage: 4, subject: null, size: 'short' } });
  });
  it('한 사람 코스는 짧고, 모든 단계에서 대장 로봇으로 끝난다', () => {
    for (let st = 0; st < 5; st++) for (const size of ['short', 'normal'] as Size[]) for (let seed = 0; seed < 40; seed++) {
      const c = buildCourse(classLevel(st, size), 'normal', seed), sec = c.length / c.speed; expect(c.obstacles).toHaveLength(SIZE[size].run + 1); expect(c.obstacles.at(-1)!.kind).toBe('boss');
      expect(sec).toBeGreaterThan(20); expect(sec).toBeLessThan(size === 'short' ? 40 : 56);
    }
    expect(makeQuestions('hard', 1, 5)).toHaveLength(5); expect(packQuestions({ title: '', items: Array.from({ length: 9 }, (_, i) => ({ q: `${i}`, a: `a${i}`, x: '' })) }, 1, 5)).toHaveLength(5);
  });
});
