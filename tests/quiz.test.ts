import { describe, expect, it } from 'vitest';
import { judge, newTally, Tempo } from '../src/course';
import { zeroPoses, type Sample } from '../src/motion';
import { buildQuiz, makeQuestions, QUIZ_COUNT, solution, SUBJECT_IDS, WORDS } from '../src/quiz';
import { addQuiz, award, emptyRecords, parseRecords } from '../src/records';

describe('퀴즈 달리기', () => {
  it('문제가 겹치지 않고, 정답이 맞으며, 정답 쪽이 고르게 나온다', () => {
    const dict = new Map(WORDS.flat().flatMap(([e, k]) => [[e, k], [k, e]]));
    for (const s of SUBJECT_IDS) for (let seed = 0; seed < 200; seed++) {
      const qs = makeQuestions(s, seed); expect(qs).toHaveLength(QUIZ_COUNT); expect(new Set(qs.map((q) => q.q)).size).toBe(QUIZ_COUNT);
      expect(qs.filter((q) => q.answer < 0)).toHaveLength(QUIZ_COUNT / 2); expect(qs.map((q) => (q.answer < 0 ? 'L' : 'R')).join('')).not.toMatch(/LLLL|RRRR/);
      for (const q of qs) {
        const m = q.q.match(/^(\d) × (\d)$/); expect(q.left).not.toBe(q.right);
        if (m) { expect(solution(q)).toBe(String(+m[1] * +m[2])); expect(Number(q.left)).toBeGreaterThan(0); expect(Number(q.right)).toBeGreaterThan(0); if (s === 'easy') expect(+m[1]).toBeLessThanOrEqual(5); if (s === 'hard') expect(+m[1]).toBeGreaterThanOrEqual(6); }
        else expect(solution(q)).toBe(dict.get(q.q));
        if (s === 'word') expect(m).toBeNull(); if (s === 'easy' || s === 'hard') expect(m).toBeTruthy();
      }
    }
  });
  it('영어 낱말과 뜻은 하나씩만 짝지어진다', () => { const w = WORDS.flat(); expect(new Set(w.map((v) => v[0])).size).toBe(w.length); expect(new Set(w.map((v) => v[1])).size).toBe(w.length); });
  it('문제마다 읽을 시간이 4.5초 넘게 있다', () => { for (const p of ['easy', 'normal', 'fast'] as const) { const c = buildQuiz('mix', p, 1); c.obstacles.forEach((o, i) => expect((o.d - (c.obstacles[i - 1]?.d ?? 0)) / c.speed).toBeGreaterThan(4.5)); } const t = new Tempo(); t.rate = 1.2; expect(t.at(buildQuiz('mix', 'normal', 1).obstacles[0])).toBe(1); });
  it('정답 쪽으로 비켜서야 맞고, 반대쪽이나 가운데는 틀린다', () => {
    for (const o of buildQuiz('easy', 'normal', 3).obstacles) {
      const j = (lane: -1 | 0 | 1, from = 0) => judge(o, 5000, 5200, Array.from({ length: 60 }, (_, i): Sample => { const t = 4000 + i * 33; return { t, airborne: false, duck: false, low: false, lane: t >= from ? lane : 0, offset: 0, poses: zeroPoses() }; }), -1e9);
      const a = o.quiz!.answer; expect(j(a)).toBe('perfect'); expect(j(a, 4950)).toBe('good'); expect(j(-a as -1 | 1)).toBe('miss'); expect(j(0)).toBe('miss');
    }
  });
  it('맞힌 개수를 기록하고 배지를 준다. 퀴즈가 없던 예전 기록도 그대로 읽는다', () => {
    const r = emptyRecords(), t = (n: number) => ({ ...newTally(), perfect: n, miss: 10 - n }); addQuiz(r, 'word', t(7)); expect(award(r, '2027-01-01')).toEqual([]);
    addQuiz(r, 'word', t(10)); addQuiz(r, 'word', t(3)); expect(r.quiz).toMatchObject({ right: 20, best: { word: 10, easy: 0 } }); expect(award(r, '2027-01-01')).toEqual(['quiz10']);
    for (let i = 0; i < 8; i++) addQuiz(r, 'easy', t(10)); expect(award(r, '2027-01-01')).toEqual(['quiz100']); expect(parseRecords(JSON.stringify(r))).toEqual(r);
    const mine = emptyRecords(); addQuiz(mine, null, t(10)); expect(mine.quiz).toEqual({ right: 10, best: { easy: 0, hard: 0, word: 0, mix: 0 } }); // 직접 만든 문제는 맞힌 수만
    const { quiz: _, ...old } = { ...emptyRecords(), moves: { jumps: 7, squats: 8, steps: 9, punches: 1 } }; expect(parseRecords(JSON.stringify(old))).toMatchObject({ moves: { jumps: 7 }, quiz: { right: 0 } });
  });
});
