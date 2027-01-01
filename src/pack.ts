/** 직접 만든 문제 묶음: 검사, 저장, 링크에 담기. 링크로 온 글은 다른 사람이 쓴 것이므로 모두 검사하고, 화면에는 esc() 를 거쳐 글자로만 넣습니다. */
export interface Item { q: string; a: string; /** 오답. 비우면 다른 문제의 정답에서 고릅니다 */ x: string }
export interface Pack { title: string; items: Item[] }
export const LIMIT = { title: 20, q: 40, a: 12, min: 2, max: 20, packs: 30 };

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** 줄바꿈·제어 문자와, 글자 방향을 바꾸거나 보이지 않는 문자를 빈칸으로 바꿉니다. */
export const clean = (s: string) => s.normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, ' ').replace(/\s+/g, ' ').trim();
const len = (s: string) => [...s].length;

/** 빈 줄을 빼고 다듬은 묶음과, 고쳐야 할 점. problem 이 없으면 쓸 수 있습니다. */
export function checkPack(p: Pack): { pack: Pack; problem: string | null } {
  const items = p.items.map((i) => ({ q: clean(i.q), a: clean(i.a), x: clean(i.x) })), title = clean(p.title) || '내 문제';
  const pack = { title, items: items.filter((i) => i.q || i.a || i.x) };
  const problem = (() => {
    if (len(title) > LIMIT.title) return `제목은 ${LIMIT.title}자까지 쓸 수 있어요.`;
    for (const [n, i] of items.entries()) {
      if (!i.q && !i.a && !i.x) continue;
      const at = `${n + 1}번 줄`;
      if (!i.q) return `${at}의 문제를 적어 주세요.`; if (!i.a) return `${at}의 정답을 적어 주세요.`;
      if (len(i.q) > LIMIT.q) return `${at}의 문제가 길어요. ${LIMIT.q}자까지 쓸 수 있어요.`;
      if (len(i.a) > LIMIT.a || len(i.x) > LIMIT.a) return `${at}의 답이 길어요. 답은 ${LIMIT.a}자까지 쓸 수 있어요.`;
      if (i.a === i.x) return `${at}의 정답과 오답이 같아요.`;
      if (!i.x && !items.some((o) => o.a && o.a !== i.a)) return `${at}의 오답을 적어 주세요. 대신 쓸 다른 정답이 없어요.`;
    }
    if (pack.items.length < LIMIT.min) return `문제를 ${LIMIT.min}개 이상 적어 주세요.`;
    if (pack.items.length > LIMIT.max) return `문제는 ${LIMIT.max}개까지 넣을 수 있어요. 지금 ${pack.items.length}개예요.`;
    return null;
  })();
  return { pack, problem };
}

/** 표에서 복사한 글이나 쉼표로 나눈 글을 문제로 바꿉니다. 한 줄에 문제, 정답, 오답 차례입니다. */
export function parseLines(text: string): Item[] {
  return text.split(/\r?\n/).filter((l) => l.trim()).map((l) => {
    if (l.includes('\t')) { const [q = '', a = '', x = ''] = l.split('\t').map(clean); return { q, a, x }; }
    const c = l.split(/[,，]/).map(clean); if (c.length < 3) return { q: c[0], a: c[1] ?? '', x: '' };
    return { q: c.slice(0, -2).join(', '), a: c.at(-2)!, x: c.at(-1)! }; // 문제 안에 쉼표가 있어도 됩니다.
  });
}

// ---------- 링크 ----------
const sum = (s: string) => { let h = 0x811c9dc5; for (const c of new TextEncoder().encode(s)) h = Math.imul(h ^ c, 0x01000193); return (h >>> 0).toString(36).padStart(7, '0'); };
/** 주소의 # 뒤에 붙일 글. # 뒤는 서버로 보내지지 않습니다. */
export function encodePack(p: Pack): string {
  const text = [p.title, ...p.items.map((i) => `${i.q}\t${i.a}\t${i.x}`)].join('\n');
  const b = btoa(String.fromCharCode(...new TextEncoder().encode(text))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  return `1${sum(text)}${b}`;
}
/** 잘렸거나 고쳐졌거나 규칙에 맞지 않으면 null */
export function decodePack(code: string): Pack | null {
  if (!/^1[0-9a-z]{7}[\w-]{4,12000}$/.test(code)) return null;
  try {
    const bytes = Uint8Array.from(atob(code.slice(8).replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); if (sum(text) !== code.slice(1, 8)) return null;
    const [title, ...rows] = text.split('\n'), { pack, problem } = checkPack({ title, items: rows.map((r) => { const [q = '', a = '', x = ''] = r.split('\t'); return { q, a, x }; }) });
    return problem ? null : pack;
  } catch { return null; }
}
/** 저장된 묶음들을 읽습니다. 깨진 것은 버립니다. */
export function parsePacks(text: string | null): Pack[] {
  try {
    const v: unknown = JSON.parse(text || '[]'); if (!Array.isArray(v)) return [];
    return v.flatMap((p) => { try { const s = (x: unknown) => (typeof x === 'string' ? x : ''), c = checkPack({ title: s(p.title), items: p.items.map((i: Item) => ({ q: s(i.q), a: s(i.a), x: s(i.x) })) }); return c.problem ? [] : [c.pack]; } catch { return []; } }).slice(0, LIMIT.packs);
  } catch { return []; }
}
