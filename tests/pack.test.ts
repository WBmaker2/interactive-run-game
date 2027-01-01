import { describe, expect, it } from 'vitest';
import { checkPack, clean, decodePack, encodePack, esc, LIMIT, parseLines, parsePacks, type Pack } from '../src/pack';
import { layQuiz, level, packQuestions, solution } from '../src/quiz';
const P: Pack = { title: '사회 3단원', items: [{ q: '우리나라의 수도는?', a: '서울', x: '부산' }, { q: '독도가 있는 바다는?', a: '동해', x: '' }, { q: '1 < 2 & "참"?', a: '<b>참</b>', x: "거'짓" }] };

describe('내 문제 만들기', () => {
  it('링크에 담았다가 그대로 꺼낸다 (가장 긴 묶음까지)', () => {
    expect(decodePack(encodePack(P))).toEqual(P); expect(encodePack(P)).toMatch(/^[\w-]+$/);
    const big: Pack = { title: '가'.repeat(LIMIT.title), items: Array.from({ length: LIMIT.max }, (_, i) => ({ q: '나'.repeat(LIMIT.q - 2) + String(i).padStart(2, '0'), a: '다'.repeat(LIMIT.a), x: '😀'.repeat(LIMIT.a) })) };
    expect(decodePack(encodePack(big))).toEqual(big); expect(encodePack(big).length).toBeLessThan(8000);
  });
  it('잘리거나 바뀐 링크, 규칙에 맞지 않는 링크는 열지 않는다', () => {
    const c = encodePack(P); for (let n = 0; n < c.length; n++) expect(decodePack(c.slice(0, n))).toBeNull();
    expect(decodePack(`${c.slice(0, 20)}${c[20] === 'A' ? 'B' : 'A'}${c.slice(21)}`)).toBeNull(); expect(decodePack('<script>')).toBeNull(); expect(decodePack('1'.repeat(99999))).toBeNull();
    for (const bad of [{ title: 't', items: [P.items[0]] }, { title: 'ㄱ'.repeat(21), items: P.items }, { title: 't', items: Array(21).fill(P.items[0]) }, { title: 't', items: [P.items[0], { q: 'q'.repeat(41), a: '1', x: '2' }] }]) expect(decodePack(encodePack(bad))).toBeNull();
  });
  it('보이지 않는 문자와 줄바꿈을 지우고, 화면에 넣을 때는 글자로만 바꾼다', () => {
    expect(clean(' a\n\tb\u202Ec\u200b\u0000 ')).toBe('a b c'); expect(esc(`<img src=x onerror="a('&')">`)).not.toMatch(/[<>"']/);
  });
  it('고쳐야 할 줄을 알려 준다', () => {
    const e = (...items: [string, string, string][]) => checkPack({ title: '', items: items.map(([q, a, x]) => ({ q, a, x })) }).problem;
    expect(e(['a', '1', '2'], ['', '', ''], ['b', '', ''])).toContain('3번 줄의 정답'); expect(e(['', '1', ''])).toContain('1번 줄의 문제'); expect(e(['a', '1', '1'], ['b', '2', ''])).toContain('같아요');
    expect(e(['a', '1', '2'])).toContain('2개 이상'); expect(e(['a', '1', ''], ['b', '1', ''])).toContain('오답을 적어'); expect(e(['a', '1', ''], ['b', '2', ''])).toBeNull(); expect(checkPack({ title: ' ', items: P.items }).pack.title).toBe('내 문제');
  });
  it('표에서 복사한 글과 쉼표로 나눈 글을 읽는다', () => {
    expect(parseLines('수도는?\t서울\t부산\r\n\n바다는?\t동해\n')).toEqual([{ q: '수도는?', a: '서울', x: '부산' }, { q: '바다는?', a: '동해', x: '' }]);
    expect(parseLines('빨강, 파랑을 섞으면?, 보라, 초록\n꽃, 해바라기')).toEqual([{ q: '빨강, 파랑을 섞으면?', a: '보라', x: '초록' }, { q: '꽃', a: '해바라기', x: '' }]);
  });
  it('모든 문제를 한 번씩 내고, 비운 오답은 다른 정답에서 고르며, 긴 문제는 시간을 더 준다', () => {
    const long = '가'.repeat(40), pack = { title: 't', items: [...P.items, { q: long, a: 'ㄱ', x: 'ㄴ' }] };
    for (let seed = 0; seed < 100; seed++) {
      const qs = packQuestions(pack, seed); expect(qs.map((q) => q.q).sort()).toEqual(pack.items.map((i) => i.q).sort());
      for (const q of qs) { const i = pack.items.find((v) => v.q === q.q)!, wrong = q.answer < 0 ? q.right : q.left; expect(solution(q)).toBe(i.a); expect(wrong).not.toBe(i.a); if (i.x) expect(wrong).toBe(i.x); else expect(pack.items.map((v) => v.a)).toContain(wrong); }
      const c = layQuiz(qs, level('t', 2), 'normal').obstacles, gap = (i: number) => (c[i].d - (c[i - 1]?.d ?? 8)) / 8; c.forEach((o, i) => expect(gap(i)).toBeCloseTo(o.quiz!.q === long ? 9.36 : 6, 1));
    }
  });
  it('저장한 묶음을 읽고, 깨진 것만 버린다', () => {
    expect(parsePacks(JSON.stringify([P, { title: 3 }, null, { title: 'x', items: [] }]))).toEqual([P]); for (const bad of [null, '', '{', '{}', '7']) expect(parsePacks(bad)).toEqual([]);
  });
});
