import { describe, expect, it } from 'vitest';
import { newTally } from '../src/course';
import { add, checkName, current, find, hasRecords, parsePeople, PEOPLE, remove, rename, type People } from '../src/people';
import { addStage, emptyRecords } from '../src/records';
const score = (n: number) => { const r = emptyRecords(); addStage(r, 0, { ...newTally(), perfect: 9, score: n }); return r; };

describe('이름별 기록', () => {
  it('이름마다 기록이 섞이지 않고, 저장했다가 그대로 읽는다', () => {
    const p = parsePeople(null); add(p, '별'); add(p, '달'); expect(p.now).toBe('달');
    addStage(current(p)!.records, 0, { ...newTally(), perfect: 9, score: 500 }); current(p)!.best = 500; find(p, '별')!.style = 'chair'; find(p, '달')!.learned = true;
    expect(hasRecords(find(p, '별')!.records)).toBe(false); expect(parsePeople(JSON.stringify(p))).toEqual(p);
  });
  it('이름 없이 쌓은 기록을 새 이름이 이어받는다', () => { const p = parsePeople(''); add(p, '해', { best: 700, records: score(300) }); expect(current(p)).toMatchObject({ best: 700, records: score(300) }); });
  it('이름을 고쳐도 기록은 남고, 지우면 이름 없이로 돌아간다', () => {
    const p = parsePeople(null); add(p, '별', { best: 1, records: score(9) }); rename(p, '별', '샛별'); expect(p.now).toBe('샛별'); expect(current(p)!.records).toEqual(score(9));
    add(p, '달'); remove(p, '샛별'); expect(p.now).toBe('달'); remove(p, '달'); expect(p).toEqual({ now: '', list: [] });
  });
  it('빈 이름, 같은 이름, 너무 많은 이름을 막는다', () => {
    const p = parsePeople(null); add(p, '별'); expect(checkName(p, ' \n ').problem).toBeTruthy(); expect(checkName(p, ' 별 ').problem).toBeTruthy(); expect(checkName(p, '별', '별').problem).toBeNull(); expect([...checkName(p, '가'.repeat(40)).name]).toHaveLength(PEOPLE.name);
    for (let i = 1; i < PEOPLE.max; i++) add(p, `${i}번`); expect(checkName(p, '하나 더').problem).toBeTruthy(); expect(checkName(p, '샛별', '별').problem).toBeNull();
  });
  it('깨진 저장 내용은 버린다', () => {
    const none: People = { now: '', list: [] }; for (const bad of ['{', '3', '[]', '{"list":5}', '{"now":"x","list":[null,{"name":7},{"name":""}]}']) expect(parsePeople(bad), bad).toEqual(none);
    expect(parsePeople('{"now":"나","list":[{"name":"가","best":"x","style":"fly","records":3},{"name":"가"}]}')).toEqual({ now: '', list: [{ name: '가', best: 0, records: emptyRecords() }] });
  });
});
