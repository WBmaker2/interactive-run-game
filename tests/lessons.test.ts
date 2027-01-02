import { describe, expect, it } from 'vitest';
import { ACTION, adapt, buildCourse, newTally } from '../src/course';
import { Coach, LESSON_IDS, LESSON_LEVELS, LESSON_POSES, novice, words, type Lesson } from '../src/lessons';
import { newState, type MotionState } from '../src/motion';
import { addDrill, addMoves, addStage, emptyRecords } from '../src/records';
import { STYLE_IDS } from '../src/style';
const see = (more: Partial<MotionState> = {}): MotionState => ({ ...newState(), visible: true, ...more });
const coach = (l: Lesson, s = see()) => new Coach(l, 'full', s);

describe('처음 배우기', () => {
  it('배운 동작이 그대로 장애물로 나온다', () => {
    const want: Record<Lesson, string[]> = { run: ['run'], jump: ['jump', 'jump'], side: ['right', 'left'], duck: ['duck', 'duck'], punch: ['punch', 'boss'], pose: ['pose', 'pose'] };
    for (const l of LESSON_IDS) for (const style of STYLE_IDS) {
      const poses = [...LESSON_POSES], c = buildCourse(LESSON_LEVELS[l], 'easy', 7, () => poses.shift()!), obs = c.obstacles.map((o) => adapt(o, style));
      expect(obs.map((o) => ACTION[o.kind])).toEqual(want[l]); expect((obs[0].start ?? obs[0].d) / c.speed, l).toBeGreaterThan(2);
      if (l === 'pose') expect(obs.map((o) => o.pose)).toEqual(LESSON_POSES);
    }
  });
  it('앉아서 할 때의 안내에는 다리를 쓰는 말이 없다', () => { for (const l of LESSON_IDS) expect(Object.values(words('chair', l)).join(' '), l).not.toMatch(/한 걸음|발|엉덩이|앉/); });
  it('전부터 센 횟수는 빼고, 정해진 만큼 하면 끝난다', () => {
    const c = coach('jump', see({ jumps: 5 })); expect(c.update(see({ jumps: 5 }), 0.1)).toBe(false); expect(c.update(see({ jumps: 6 }), 0.1)).toBe(true); expect(c.done).toBe(false); c.update(see({ jumps: 7 }), 0.1); expect(c.done).toBe(true);
  });
  it('제대로 앉은 것만, 일어났다가 다시 앉을 때마다 센다', () => {
    const c = coach('duck'), low = see({ duck: true, low: true }); c.update(low, 0.1); expect(c.n).toBe(0); // 앉은 채로 시작
    c.update(see(), 0.1); c.update(see({ duck: true }), 0.1); expect(c.n).toBe(0); c.update(low, 0.1); c.update(low, 0.1); expect(c.n).toBe(1); c.update(see(), 0.1); c.update(low, 0.1); expect(c.done).toBe(true);
  });
  it('양쪽을 모두 해 보고 가운데로 돌아와야 끝난다', () => {
    const c = coach('side'); c.update(see({ lane: 1 }), 0.1); c.update(see(), 0.1); c.update(see({ lane: 1 }), 0.1); expect(c.n).toBe(1); c.update(see({ lane: -1 }), 0.1); expect(c.n).toBe(2); expect(c.done).toBe(false); c.update(see(), 0.1); expect(c.done).toBe(true);
  });
  it('모양은 잠깐 멈춰 있어야 한다', () => { const c = coach('pose'), on = see(); on.poses.T = 0.9; c.update(on, 0.5); c.update(see(), 0.1); c.update(on, 0.5); expect(c.done).toBe(false); c.update(on, 0.3); expect(c.done).toBe(true); });
  it('몸이 안 보이는 동안에는 막힌 시간을 세지 않고, 해내면 처음부터 다시 센다', () => {
    const c = coach('punch'); c.update(see(), 3); c.update(see({ visible: false }), 9); expect(c.stuck).toBe(3); c.update(see({ punches: 1 }), 1); expect(c.stuck).toBe(0);
  });
  it('단계나 연습을 해 본 사람에게는 먼저 권하지 않는다', () => {
    const r = emptyRecords(); expect(novice(r, 0)).toBe(true); addMoves(r, { jumps: 3, squats: 2, steps: 9, punches: 1 }); expect(novice(r, 0)).toBe(true); expect(novice(r, 50)).toBe(false);
    const a = emptyRecords(); addStage(a, 2, { ...newTally(), good: 1, score: 60 }); expect(novice(a, 0)).toBe(false); const b = emptyRecords(); addDrill(b, 'jump', { ...newTally(), good: 1 }); expect(novice(b, 0)).toBe(false);
  });
});
