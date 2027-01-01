/** 퀴즈 달리기: 문제 만들기와 정답 문 코스. 화면과 무관한 순수 로직입니다. */
import { PACE, rng, type Level, type Obstacle, type Pace } from './course';

/** answer: -1 = 왼쪽이 정답, 1 = 오른쪽이 정답 */
export interface Question { q: string; ask: string; left: string; right: string; answer: -1 | 1 }
export type Subject = 'easy' | 'hard' | 'word' | 'mix';
export const QUIZ_COUNT = 10;
const level = (name: string, theme: number): Level => ({ name, sub: '', kinds: ['quiz'], fresh: [], sprints: [], count: QUIZ_COUNT, speed: 8, /** 문제를 읽고 풀 시간 */ every: 6, theme });
export const SUBJECTS: Record<Subject, { label: string; art: string; level: Level }> = {
  easy: { label: '구구단 2~5단', art: '3×4', level: level('구구단 2~5단', 0) },
  hard: { label: '구구단 6~9단', art: '7×8', level: level('구구단 6~9단', 3) },
  word: { label: '영어 단어', art: 'abc', level: level('영어 단어', 1) },
  mix: { label: '섞어서', art: '?!', level: level('섞어서', 2) },
};
export const SUBJECT_IDS = Object.keys(SUBJECTS) as Subject[];

/** 같은 묶음 안에서 오답을 고르므로, 한 묶음에는 뜻이 겹치는 낱말을 넣지 않습니다. */
export const WORDS: [string, string][][] = [
  [['dog', '개'], ['cat', '고양이'], ['bird', '새'], ['fish', '물고기'], ['lion', '사자'], ['tiger', '호랑이'], ['bear', '곰'], ['rabbit', '토끼'], ['pig', '돼지'], ['cow', '소'], ['horse', '말'], ['monkey', '원숭이'], ['elephant', '코끼리'], ['duck', '오리']],
  [['apple', '사과'], ['grape', '포도'], ['strawberry', '딸기'], ['milk', '우유'], ['water', '물'], ['egg', '달걀'], ['bread', '빵'], ['carrot', '당근'], ['potato', '감자'], ['onion', '양파'], ['salt', '소금'], ['sugar', '설탕']],
  [['red', '빨간색'], ['blue', '파란색'], ['green', '초록색'], ['yellow', '노란색'], ['black', '검은색'], ['white', '하얀색'], ['pink', '분홍색'], ['purple', '보라색']],
  [['eye', '눈'], ['nose', '코'], ['ear', '귀'], ['mouth', '입'], ['hand', '손'], ['foot', '발'], ['head', '머리'], ['arm', '팔'], ['leg', '다리']],
  [['book', '책'], ['pencil', '연필'], ['eraser', '지우개'], ['bag', '가방'], ['desk', '책상'], ['chair', '의자'], ['school', '학교'], ['teacher', '선생님'], ['student', '학생'], ['friend', '친구']],
  [['sun', '해'], ['moon', '달'], ['star', '별'], ['sky', '하늘'], ['tree', '나무'], ['flower', '꽃'], ['sea', '바다'], ['mountain', '산'], ['rain', '비'], ['wind', '바람']],
  [['car', '자동차'], ['bike', '자전거'], ['ship', '배'], ['train', '기차'], ['airplane', '비행기']],
];

type Raw = { key: string; q: string; ask: string; right: string; wrong: string };
function times(r: () => number, lo: number, hi: number): Raw {
  const a = lo + Math.floor(r() * (hi - lo + 1)), b = 2 + Math.floor(r() * 8), ans = a * b;
  const near = [a * (b + 1), a * (b - 1), (a + 1) * b, (a - 1) * b, ans + 1, ans - 1, ans + 10, ans - 10].filter((v) => v > 0 && v !== ans); // 실제로 헷갈리는 값
  return { key: `${a}x${b}`, q: `${a} × ${b}`, ask: '답은 무엇일까요?', right: String(ans), wrong: String(near[Math.floor(r() * near.length)]) };
}
function word(r: () => number): Raw {
  let n = Math.floor(r() * WORDS.flat().length), set = WORDS[0];
  for (set of WORDS) { if (n < set.length) break; n -= set.length; }
  const [en, ko] = set[n], [en2, ko2] = set[(n + 1 + Math.floor(r() * (set.length - 1))) % set.length];
  return r() < 0.5 ? { key: en, q: en, ask: '무슨 뜻일까요?', right: ko, wrong: ko2 } : { key: en, q: ko, ask: '영어로 무엇일까요?', right: en, wrong: en2 };
}
/** 겹치지 않는 문제를 만듭니다. 정답은 좌우에 반반 나오고, 같은 쪽이 네 번 이어지지 않습니다. */
export function makeQuestions(subject: Subject, seed: number, count = QUIZ_COUNT): Question[] {
  const r = rng(seed), seen = new Set<string>(), out: Question[] = [];
  let sides: (-1 | 1)[];
  do { sides = Array.from({ length: count }, (_, i) => ({ s: (i % 2 ? 1 : -1) as -1 | 1, o: r() })).sort((a, b) => a.o - b.o).map((v) => v.s); } while (sides.some((s, i) => i > 2 && s === sides[i - 1] && s === sides[i - 2] && s === sides[i - 3]));
  while (out.length < count) {
    const raw = subject === 'easy' ? times(r, 2, 5) : subject === 'hard' ? times(r, 6, 9) : subject === 'word' || out.length % 2 ? word(r) : times(r, 2, 9);
    if (seen.has(raw.key)) continue; seen.add(raw.key);
    const answer = sides[out.length]; out.push({ q: raw.q, ask: raw.ask, left: answer < 0 ? raw.right : raw.wrong, right: answer < 0 ? raw.wrong : raw.right, answer });
  }
  return out;
}
export const solution = (q: Question) => (q.answer < 0 ? q.left : q.right);

/** 정답 문 코스. 문제마다 읽고 풀 시간이 같도록 같은 간격으로 놓습니다. */
export function buildQuiz(subject: Subject, pace: Pace, seed: number): { obstacles: Obstacle[]; length: number; speed: number } {
  const lv = SUBJECTS[subject].level, speed = lv.speed / Math.sqrt(PACE[pace]), step = lv.every * PACE[pace] * speed;
  const obstacles = makeQuestions(subject, seed).map((quiz, id): Obstacle => ({ id, kind: 'quiz', d: step * (id + 1) + speed, quiz }));
  return { obstacles, length: obstacles.at(-1)!.d + speed * 2, speed };
}
