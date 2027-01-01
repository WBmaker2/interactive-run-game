/** 수업용 모드: 모둠 명단, 뛰는 차례, 모둠 점수. 이름은 이 브라우저(localStorage)에만 두고 밖으로 보내지 않습니다. 화면과 무관한 순수 로직입니다. */
import { LEVELS, type Level } from './course';
import type { Style } from './motion';
import { checkPack, clean, type Pack } from './pack';
import { SUBJECT_IDS, type Subject } from './quiz';
import { MOVES, type Moves } from './records';

export interface Member { name: string; /** 아직 안 뛰었으면 null */ score: number | null; /** 결석 등으로 건너뜀 */ skip: boolean; /** 움직임 방식. 온몸으로 하면 적지 않습니다 */ style?: Style }
export interface Group { name: string; members: Member[] }
export type Size = 'short' | 'normal';
/** 무엇을 할지. subject 도 pack 도 없으면 stage 단계의 장애물 달리기 */
export interface Activity { stage: number; subject: Subject | null; pack: Pack | null; size: Size }
export interface Klass { groups: Group[]; activity: Activity; /** 모두 함께 움직인 횟수 */ moves: Moves }
export type Turn = [group: number, member: number];
export const MAX = { groups: 6, members: 10, name: 10 };
/** 한 사람이 만나는 장애물(대장 로봇 빼고) 또는 문제 수 */
export const SIZE: Record<Size, { label: string; run: number; quiz: number }> = { short: { label: '짧게 (30초쯤)', run: 6, quiz: 5 }, normal: { label: '보통 (45초쯤)', run: 10, quiz: 8 } };

const noMoves = (): Moves => ({ jumps: 0, squats: 0, steps: 0, punches: 0 });
const cut = (s: string) => [...clean(s)].slice(0, MAX.name).join('');
/** 쉼표, 줄바꿈, 표의 칸으로 나눈 이름들 */
export const parseNames = (text: string) => text.split(/[,，、\t\r\n]+/).map(cut).filter(Boolean);
/** 전체 명단을 차례대로 한 명씩 모둠에 나눕니다. */
export const deal = (names: string[], n: number) => Array.from({ length: n }, (_, g) => names.filter((_, i) => i % n === g));

/** 적은 명단으로 모둠을 만듭니다. 고치는 중이면 같은 모둠의 같은 이름은 점수를 이어 갑니다. */
export function makeGroups(input: { name: string; members: string[] }[], old: Group[] = []): { groups: Group[]; problem: string | null } {
  const groups = input.map((g, i) => {
    const left = [...(old[i]?.members ?? [])];
    return { name: cut(g.name) || `${i + 1}모둠`, members: g.members.map((name): Member => { const at = left.findIndex((m) => m.name === name); return at < 0 ? { name, score: null, skip: false } : left.splice(at, 1)[0]; }) };
  }).filter((g) => g.members.length);
  const big = groups.find((g) => g.members.length > MAX.members);
  return { groups, problem: !groups.length ? '이름을 한 명 이상 적어 주세요.' : groups.length > MAX.groups ? `모둠은 ${MAX.groups}개까지 만들 수 있어요.` : big ? `${big.name}에 ${big.members.length}명이 있어요. 한 모둠은 ${MAX.members}명까지 넣을 수 있어요.` : null };
}
export const newClass = (groups: Group[]): Klass => ({ groups, activity: { stage: 0, subject: null, pack: null, size: 'short' }, moves: noMoves() });
/** 명단은 두고 점수만 처음으로 */
export function restart(k: Klass) { k.groups.forEach((g) => g.members.forEach((m) => { m.score = null; m.skip = false; })); k.moves = noMoves(); }

/** 다음 차례: 모둠이 돌아가며 한 명씩. 모두 끝났으면 null */
export function nextTurn(k: Klass, except?: Turn): Turn | null {
  for (let m = 0; m < MAX.members; m++) for (let g = 0; g < k.groups.length; g++) { const p = k.groups[g].members[m]; if (p && p.score === null && !p.skip && !(except && except[0] === g && except[1] === m)) return [g, m]; }
  return null;
}
export const started = (k: Klass) => k.groups.some((g) => g.members.some((m) => m.score !== null));
export function finish(k: Klass, [g, m]: Turn, score: number, moves: Moves) { Object.assign(k.groups[g].members[m], { score, skip: false }); for (const [key] of MOVES) k.moves[key] += Math.max(0, moves[key]); }

export interface Standing { at: number; name: string; sum: number; runs: number; avg: number; rank: number }
/** 모둠 순위. 모둠마다 뛴 사람 수가 달라도 공평하도록 한 사람 평균으로 견줍니다(수가 같으면 합계 순서와 같습니다). */
export function standings(k: Klass): Standing[] {
  const list = k.groups.map((g, at) => { const s = g.members.flatMap((m) => (m.score === null ? [] : [m.score])), sum = s.reduce((a, b) => a + b, 0); return { at, name: g.name, sum, runs: s.length, avg: s.length ? Math.round(sum / s.length) : 0, rank: 0 }; });
  const exact = (s: Standing) => (s.runs ? s.sum / s.runs : -1);
  list.forEach((s) => (s.rank = 1 + list.filter((o) => exact(o) > exact(s)).length));
  return list.sort((a, b) => a.rank - b.rank || a.at - b.at);
}
/** 뛴 사람 수가 모둠마다 다른지 */
export const uneven = (s: Standing[]) => new Set(s.map((v) => v.runs)).size > 1;

/** 한 사람이 뛰는 짧은 코스 */
export function classLevel(stage: number, size: Size): Level {
  const lv = LEVELS[stage], count = SIZE[size].run;
  return { ...lv, fresh: [], sprints: [4], chains: lv.chains ? [1, 6].filter((i) => i < count - 1) : undefined, count };
}

/** 저장된 글을 읽습니다. 쓸 수 없으면 null */
export function parseClass(text: string | null): Klass | null {
  try {
    const v = JSON.parse(text || 'null') as Klass | null; if (!v || !Array.isArray(v.groups)) return null;
    const num = (x: unknown) => (typeof x === 'number' && x >= 0 && Number.isFinite(x) ? Math.floor(x) : null), str = (x: unknown) => (typeof x === 'string' ? cut(x) : '');
    const groups = v.groups.slice(0, MAX.groups).map((g, i): Group => ({ name: str(g.name) || `${i + 1}모둠`, members: g.members.slice(0, MAX.members).map((m) => ({ name: str(m.name), score: num(m.score), skip: m.skip === true, ...(m.style === 'quiet' || m.style === 'chair' ? { style: m.style } : {}) })).filter((m) => m.name) })).filter((g) => g.members.length);
    if (!groups.length) return null;
    const k = newClass(groups), a = v.activity, p = a?.pack ? checkPack(a.pack) : null;
    k.activity = { stage: Math.min(LEVELS.length - 1, num(a?.stage) ?? 0), subject: SUBJECT_IDS.find((s) => s === a?.subject) ?? null, pack: p && !p.problem ? p.pack : null, size: a?.size === 'normal' ? 'normal' : 'short' };
    for (const [key] of MOVES) k.moves[key] = num(v.moves?.[key]) ?? 0;
    return k;
  } catch { return null; }
}
