/** 기록과 배지. 이 브라우저(localStorage)에만 저장하고 밖으로 보내지 않습니다. 화면과 무관한 순수 로직입니다. */
import { QUIZ_COUNT, SUBJECT_IDS, type Subject } from './quiz';
import { DRILLS, LEVELS, stars, type Drill, type Tally } from './course';

export interface Moves { jumps: number; squats: number; steps: number; punches: number }
export type Badge = 'first' | 'star3' | 'clean' | 'combo10' | 'combo20' | 'all' | 'allStars' | 'jump100' | 'squat100' | 'step1000' | 'drills' | 'duo' | 'team' | 'quiz10' | 'quiz100' | 'boss1' | 'boss10';
export interface Records { stages: { stars: number; score: number }[]; moves: Moves; drills: Drill[]; /** 맞힌 문제를 모두 더한 수와, 과목마다 한 번에 가장 많이 맞힌 수 */ quiz: { right: number; best: Record<Subject, number> }; /** 쓰러뜨린 대장 로봇 수 */ bosses: number; /** 받은 배지와 받은 날 */ badges: Partial<Record<Badge, string>> }
export const MOVES: [keyof Moves, string, string][] = [['jumps', '점프', '번'], ['squats', '앉기', '번'], ['steps', '발걸음', '보'], ['punches', '펀치', '번']];
export const BADGES: Record<Badge, { label: string; how: string }> = {
  first: { label: '첫 완주', how: '별을 받으며 한 단계 끝내기' },
  star3: { label: '별 셋', how: '한 단계에서 별 세 개 받기' },
  clean: { label: '실수 없음', how: '한 번도 놓치지 않고 한 단계 끝내기' },
  combo10: { label: '10 콤보', how: '열 번 연속 성공하기' },
  combo20: { label: '20 콤보', how: '스무 번 연속 성공하기' },
  all: { label: '하늘길 완주', how: '다섯 단계 모두에서 별 받기' },
  allStars: { label: '별 부자', how: '다섯 단계 모두 별 세 개 받기' },
  jump100: { label: '점프왕', how: '점프를 모두 100번 하기' },
  squat100: { label: '튼튼 다리', how: '앉기를 모두 100번 하기' },
  step1000: { label: '천 걸음', how: '제자리에서 모두 1,000보 뛰기' },
  drills: { label: '연습 벌레', how: '열 가지 동작 모두 연습하기' },
  duo: { label: '멋진 승부', how: '둘이 대결을 끝까지 하기' },
  team: { label: '환상의 짝꿍', how: '둘이 협동에서 모든 단계의 목표 이루기' },
  quiz10: { label: '만점 박사', how: '퀴즈 열 문제를 모두 맞히기' },
  quiz100: { label: '퀴즈왕', how: '퀴즈를 모두 100문제 맞히기' },
  boss1: { label: '대장 격파', how: '단계 끝에서 대장 로봇 쓰러뜨리기' },
  boss10: { label: '펀치왕', how: '대장 로봇을 모두 10번 쓰러뜨리기' },
};
export const BADGE_IDS = Object.keys(BADGES) as Badge[];
const DRILL_IDS = Object.keys(DRILLS) as Drill[];

export const emptyRecords = (): Records => ({ stages: LEVELS.map(() => ({ stars: 0, score: 0 })), moves: { jumps: 0, squats: 0, steps: 0, punches: 0 }, drills: [], quiz: { right: 0, best: { easy: 0, hard: 0, word: 0, mix: 0 } }, bosses: 0, badges: {} });
/** 저장된 글을 읽습니다. 깨졌거나 모르는 값은 버리고 읽을 수 있는 것만 살립니다. */
export function parseRecords(text: string | null): Records {
  const r = emptyRecords(); let v: Partial<Records> | null = null;
  try { v = JSON.parse(text ?? 'null'); } catch { /* 처음부터 */ }
  if (!v || typeof v !== 'object') return r;
  const num = (x: unknown, max = Infinity) => (typeof x === 'number' && x > 0 ? Math.min(max, Math.floor(x)) : 0);
  r.stages = r.stages.map((_, i) => ({ stars: num(v.stages?.[i]?.stars, 3), score: num(v.stages?.[i]?.score) }));
  for (const [k] of MOVES) r.moves[k] = num(v.moves?.[k]);
  r.drills = DRILL_IDS.filter((d) => Array.isArray(v.drills) && v.drills.includes(d));
  r.quiz.right = num(v.quiz?.right); for (const s of SUBJECT_IDS) r.quiz.best[s] = num(v.quiz?.best?.[s], QUIZ_COUNT);
  r.bosses = num(v.bosses);
  for (const b of BADGE_IDS) { const d = v.badges?.[b]; if (typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d)) r.badges[b] = d; }
  return r;
}

export function addMoves(r: Records, m: Moves) { for (const [k] of MOVES) r.moves[k] += Math.max(0, m[k]); }
/** 혼자 한 단계를 끝냈을 때. 별과 점수는 각각 가장 좋았던 것을 남깁니다. 점수를 처음 세웠거나 넘었으면 true */
export function addStage(r: Records, level: number, t: Tally): boolean {
  const s = r.stages[level], best = t.score > s.score;
  s.stars = Math.max(s.stars, stars(t)); s.score = Math.max(s.score, t.score);
  return best;
}
export function addDrill(r: Records, d: Drill, t: Tally) { if (t.perfect + t.good > 0 && !r.drills.includes(d)) r.drills.push(d); }

export function addQuiz(r: Records, /** 직접 만든 문제면 null: 맞힌 수만 더합니다 */ s: Subject | null, t: Tally) { const n = t.perfect + t.good; r.quiz.right += n; if (s) r.quiz.best[s] = Math.max(r.quiz.best[s], n); }

/** 새로 받게 된 배지를 기록하고 돌려줍니다. now 는 방금 끝낸 것 */
export function award(r: Records, day: string, now: { stage?: Tally; duo?: boolean; team?: boolean } = {}): Badge[] {
  const t = now.stage, got: Record<Badge, boolean> = {
    first: r.stages.some((s) => s.stars > 0), star3: r.stages.some((s) => s.stars === 3), clean: !!t && t.miss === 0 && t.perfect + t.good > 0,
    combo10: !!t && t.best >= 10, combo20: !!t && t.best >= 20,
    all: r.stages.every((s) => s.stars > 0), allStars: r.stages.every((s) => s.stars === 3),
    jump100: r.moves.jumps >= 100, squat100: r.moves.squats >= 100, step1000: r.moves.steps >= 1000,
    drills: r.drills.length === DRILL_IDS.length, duo: !!now.duo, team: !!now.team,
    quiz10: SUBJECT_IDS.some((s) => r.quiz.best[s] === QUIZ_COUNT), quiz100: r.quiz.right >= 100,
    boss1: r.bosses >= 1, boss10: r.bosses >= 10,
  };
  const fresh = BADGE_IDS.filter((b) => got[b] && !r.badges[b]);
  for (const b of fresh) r.badges[b] = day;
  return fresh;
}
