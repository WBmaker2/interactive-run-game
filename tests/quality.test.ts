import { describe, expect, it } from 'vitest';
import { LOOKS, Quality } from '../src/quality';

/** fps(품질) 로 s 초 동안 그립니다. */
const run = (q: Quality, s: number, fps: (level: number) => number) => { for (let t = 0; t < s; ) { const dt = 1 / fps(q.level); q.tick(dt); t += dt; } return q.level; };

describe('그림 품질', () => {
  it('부드러우면 그대로 둔다', () => expect(run(new Quality(), 120, () => 60)).toBe(0));
  it('끊기면 부드러워질 때까지만 낮춘다', () => { const q = new Quality(); expect(run(q, 25, (l) => [25, 36, 58, 60][l])).toBe(2); });
  it('아주 느리면 가장 낮은 품질까지 간다', () => expect(run(new Quality(), 60, (l) => [10, 14, 19, 27][l])).toBe(3));
  it('낮춰도 빨라지지 않으면 되돌리고 더 바꾸지 않는다', () => { const q = new Quality(); expect(run(q, 60, () => 30)).toBe(0); expect(q.settled).toBe(true); });
  it('첫 단계에서 빨라지지 않아도 끝까지 낮춰 본다', () => expect(run(new Quality(), 40, (l) => [25, 25, 34, 52][l])).toBe(3));
  it('잠깐 끊긴 것으로는 낮추지 않는다', () => { const q = new Quality(); run(q, 5, () => 60); run(q, 1.5, () => 20); expect(run(q, 20, () => 60)).toBe(0); });
  it('오래 부드러우면 한 번만 다시 올려 보고, 끊기면 다시 낮춘다', () => { const q = new Quality(1), seen = new Set<number>(); let ups = 0, was = 1; for (let i = 0; i < 200; i++) { run(q, 1, (l) => [30, 60, 60, 60][l]); seen.add(q.level); if (q.level < was) ups++; was = q.level; } expect(ups).toBe(1); expect(q.level).toBe(1); expect(seen.has(0)).toBe(true); });
  it('다른 창을 보고 온 시간은 세지 않는다', () => { const q = new Quality(); for (let i = 0; i < 50; i++) q.tick(3); expect(q.level).toBe(0); });
  it('저장된 값이 이상하면 가장 좋은 품질로 시작한다', () => { for (const v of [-1, 9, NaN, 1.5]) expect(new Quality(v).level).toBe(0); expect(new Quality(2).level).toBe(2); });
  it('품질은 차례로 가벼워진다', () => LOOKS.slice(1).forEach((l, i) => { expect(l.ratio).toBeLessThan(LOOKS[i].ratio); expect(l.shadow).toBeLessThanOrEqual(LOOKS[i].shadow); }));
});
