/** 이름별 기록. 한 컴퓨터를 여럿이 쓸 때 혼자 하기의 점수와 배지를 이름마다 따로 쌓습니다. 이 브라우저(localStorage)에만 저장하고 밖으로 보내지 않습니다. 화면과 무관한 순수 로직입니다. */
import type { Style } from './motion';
import { clean } from './pack';
import { emptyRecords, parseRecords, type Records } from './records';

export interface Person { name: string; /** 한 번에 모은 최고 점수 */ best: number; /** 움직임 방식. 온몸으로 하면 적지 않습니다 */ style?: Style; /** 처음 배우기를 마쳤거나 건너뜀 */ learned?: true; records: Records }
/** now 는 지금 하는 사람. 빈 글자면 이름 없이 하는 중이고, 그 기록은 예전처럼 따로 저장됩니다. */
export interface People { now: string; list: Person[] }
export const PEOPLE = { max: 30, name: 10 };
const cut = (s: string) => [...clean(s)].slice(0, PEOPLE.name).join('').trim();

/** 저장된 글을 읽습니다. 깨진 것은 버리고 읽을 수 있는 사람만 살립니다. */
export function parsePeople(text: string | null): People {
  let v: { now?: unknown; list?: unknown } | null = null; const out: People = { now: '', list: [] };
  try { v = JSON.parse(text || 'null'); } catch { /* 처음부터 */ }
  if (!v || !Array.isArray(v.list)) return out;
  for (const p of v.list as Partial<Person>[]) {
    const name = typeof p?.name === 'string' ? cut(p.name) : ''; if (!name || find(out, name) || out.list.length >= PEOPLE.max) continue;
    out.list.push({ name, best: typeof p.best === 'number' && p.best > 0 ? Math.floor(p.best) : 0, ...(p.style === 'quiet' || p.style === 'chair' ? { style: p.style } : {}), ...(p.learned === true ? { learned: true as const } : {}), records: parseRecords(JSON.stringify(p.records ?? null)) });
  }
  if (typeof v.now === 'string' && find(out, v.now)) out.now = v.now;
  return out;
}
export const find = (p: People, name: string) => p.list.find((v) => v.name === name);
export const current = (p: People) => find(p, p.now);
/** 이름이 괜찮은지 봅니다. self 는 이름을 고치는 중인 사람 */
export function checkName(p: People, text: string, self = ''): { name: string; problem: string | null } {
  const name = cut(text);
  return { name, problem: !name ? '이름을 적어 주세요.' : name !== self && find(p, name) ? '이미 있는 이름이에요. 성이나 번호를 붙여 구분해 주세요.' : !self && p.list.length >= PEOPLE.max ? `이름은 ${PEOPLE.max}명까지 넣을 수 있어요.` : null };
}
/** 새 사람을 넣고 지금 하는 사람으로 고릅니다. from 을 주면 그 기록에서 이어 갑니다. */
export function add(p: People, name: string, from?: { best: number; records: Records }) { p.list.push({ name, best: from?.best ?? 0, records: from?.records ?? emptyRecords() }); p.now = name; }
export function rename(p: People, old: string, name: string) { const v = find(p, old); if (!v) return; v.name = name; if (p.now === old) p.now = name; }
export function remove(p: People, name: string) { p.list = p.list.filter((v) => v.name !== name); if (p.now === name) p.now = ''; }
/** 남길 것이 하나라도 있는지 */
export const hasRecords = (r: Records, best = 0) => best > 0 || JSON.stringify(r) !== JSON.stringify(emptyRecords());
