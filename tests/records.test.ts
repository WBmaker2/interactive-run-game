import { describe, expect, it } from 'vitest';
import { DRILLS, newTally, type Drill } from '../src/course';
import { addDrill, addMoves, addStage, award, BADGE_IDS, emptyRecords, parseRecords } from '../src/records';
const D = '2027-01-01', tally = (o = {}) => ({ ...newTally(), ...o });

describe('기록과 배지', () => {
  it('단계마다 가장 좋은 별과 점수를 따로 남긴다', () => {
    const r = emptyRecords(); expect(addStage(r, 1, tally({ perfect: 10, score: 900 }))).toBe(true);
    expect(addStage(r, 1, tally({ perfect: 5, miss: 5, score: 1200 }))).toBe(true); expect(addStage(r, 1, tally({ perfect: 10, score: 1000 }))).toBe(false);
    expect(r.stages[1]).toEqual({ stars: 3, score: 1200 }); expect(r.stages[0]).toEqual({ stars: 0, score: 0 });
  });
  it('배지는 조건을 채운 때 한 번만 준다', () => {
    const r = emptyRecords(), t = tally({ perfect: 12, best: 12, score: 1000 }); addStage(r, 0, t);
    expect(award(r, D, { stage: t })).toEqual(['first', 'star3', 'clean', 'combo10']); expect(award(r, D, { stage: t })).toEqual([]);
    addMoves(r, { jumps: 99, squats: 100, steps: 999, punches: 1 }); expect(award(r, D)).toEqual(['squat100']);
    addMoves(r, { jumps: 1, squats: 0, steps: 1, punches: 0 }); expect(award(r, D)).toEqual(['jump100', 'step1000']);
    expect(award(r, D, { duo: true })).toEqual(['duo']); expect(award(r, D, { team: false })).toEqual([]); expect(award(r, D, { team: true })).toEqual(['team']);
    for (let i = 1; i < 5; i++) addStage(r, i, tally({ perfect: 6, miss: 4, score: 1 })); expect(award(r, D)).toEqual(['all']);
    for (let i = 1; i < 5; i++) addStage(r, i, tally({ perfect: 9, score: 1 })); expect(award(r, D)).toEqual(['allStars']);
    for (const d of Object.keys(DRILLS) as Drill[]) { expect(award(r, D)).toEqual([]); addDrill(r, d, tally({ miss: 8 })); addDrill(r, d, tally({ good: 1 })); } expect(award(r, D)).toEqual(['drills']);
    expect(award(r, D, { stage: tally({ perfect: 20, best: 20 }) }))  .toEqual(['combo20']); r.bosses = 1; expect(award(r, D)).toEqual(['boss1']); r.bosses = 10; expect(award(r, D)).toEqual(['boss10']); expect(Object.keys(r.badges).sort()).toEqual(BADGE_IDS.filter((b) => !b.startsWith('quiz')).sort());
  });
  it('가만히 서 있기만 하면 완주 배지를 주지 않는다', () => { const r = emptyRecords(), t = tally({ miss: 14 }); addStage(r, 0, t); expect(award(r, D, { stage: t })).toEqual([]); });
  it('저장한 것을 그대로 읽고, 깨진 기록은 버린다', () => {
    const r = emptyRecords(); addStage(r, 2, tally({ perfect: 9, score: 77 })); addDrill(r, 'duck', tally({ good: 1 })); award(r, D); expect(parseRecords(JSON.stringify(r))).toEqual(r);
    for (const bad of [null, '', '{', '3', '[]', '{"stages":7,"moves":null,"drills":"jump","badges":{"first":"<b>","x":"2027-01-01"}}', '{"stages":[{"stars":"9","score":-4},null]}']) expect(parseRecords(bad), String(bad)).toEqual(emptyRecords());
  });
});
