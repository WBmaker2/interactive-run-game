import { expect, test } from 'vitest';
import code from '../src/sw.js?raw';

const ROOT = 'https://x.test/game/', hex = async (t: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map((x) => x.toString(16).padStart(2, '0')).join('');
const abs = (r: unknown) => new URL(typeof r === 'string' ? r : (r as Request).url, ROOT).href;
/** 가짜 브라우저와 가짜 서버. 서버의 파일을 바꾸면 새로 배포한 것과 같습니다. */
function browser() {
  const stores = new Map<string, Map<string, Response>>(), server = new Map<string, string>(), asked: string[] = [], heard: { type: string; current?: string; latest?: string; ready?: boolean }[] = []; const net = { on: true };
  const open = async (n: string) => { const m = stores.get(n) ?? new Map<string, Response>(); stores.set(n, m); return { match: async (r: unknown) => m.get(abs(r))?.clone(), put: async (r: unknown, v: Response) => { m.set(abs(r), v); } }; };
  const caches = { open, keys: async () => [...stores.keys()], delete: async (n: string) => stores.delete(n), match: async (r: unknown) => { for (const m of stores.values()) { const v = m.get(abs(r)); if (v) return v.clone(); } return undefined; } };
  const fetch = async (r: unknown) => { const u = abs(r); if (!net.on) throw new TypeError('끊김'); asked.push(u); const t = server.get(u.split('?')[0]); return new Response(t ?? 'x', { status: t === undefined ? 404 : 200, headers: { 'content-type': 'text/plain' } }); };
  const client = { url: ROOT, postMessage: (m: never) => { heard.push(m); } };
  /** 지금 서버에 있는 파일로 만든 서비스 워커 */
  async function worker(version: string, old = '') {
    const files = await Promise.all([...server].filter(([u]) => u.startsWith(ROOT)).map(async ([u, t]) => [u.slice(ROOT.length) || './', await hex(t), t.length])), fill: Record<string, unknown> = { FILES: files, MODELS: ['https://m.test/pose'], GAME: 'game', VERSION: version, OLD: old }, on: Record<string, (e: unknown) => void> = {};
    const self = { registration: { scope: ROOT }, clients: { claim: async () => {}, matchAll: async () => [client] }, skipWaiting: async () => {}, addEventListener: (k: string, f: (e: unknown) => void) => { on[k] = f; } };
    new Function('self', 'caches', 'fetch', 'console', code.replace(/__(FILES|MODELS|GAME|VERSION|OLD)__/g, (_, k: string) => JSON.stringify(fill[k])))(self, caches, fetch, { warn() {} });
    const fire = async (k: string, x: object = {}) => { const w: Promise<unknown>[] = []; on[k]({ waitUntil: (p: Promise<unknown>) => w.push(p), source: client, ...x }); await Promise.all(w); };
    const get = async (path: string, method = 'GET') => { let got: Promise<Response> | undefined; on.fetch({ request: new Request(new URL(path, ROOT), { method }), respondWith: (p: Promise<Response>) => { got = p; }, waitUntil() {} }); return (await got)!; };
    return { fire, get, text: async (p: string) => (await get(p)).text() };
  }
  return { stores, server, asked, heard, net, worker };
}
async function first() { const b = browser(); b.server.set(ROOT, '첫 화면 1').set(ROOT + 'kit.glb', '모델 1').set(ROOT + 'same.js', '같음').set('https://m.test/pose', '인식'); const w = await b.worker('v1'); await w.fire('install'); await w.fire('activate'); return { ...b, w }; }

test('한 번 열면 인터넷이 끊겨도 모두 열린다', async () => {
  const { w, net, heard } = await first(); net.on = false;
  expect(heard.at(-1)).toMatchObject({ type: 'status', current: 'v1', latest: 'v1', ready: true });
  expect(await w.text('./?a=1')).toBe('첫 화면 1'); expect(await w.text('kit.glb')).toBe('모델 1'); expect(await w.text('https://m.test/pose')).toBe('인식');
  const head = await w.get('kit.glb', 'HEAD'); expect(head.ok).toBe(true); expect(await head.text()).toBe('');
});
test('새로 배포해도 단추를 누르기 전에는 쓰던 버전을 열고, 누르면 바뀐 파일만 받는다', async () => {
  const { server, asked, heard, stores, worker } = await first(); server.set(ROOT, '첫 화면 2').set(ROOT + 'kit.glb', '모델 2'); asked.length = 0;
  const w = await worker('v2'); await w.fire('install'); await w.fire('activate');
  expect(asked).toEqual([]); expect(heard.at(-1)).toMatchObject({ current: 'v1', latest: 'v2' }); expect(await w.text('./')).toBe('첫 화면 1'); expect(await w.text('kit.glb')).toBe('모델 1');
  await w.fire('message', { data: 'update' });
  expect(heard.at(-1)!.type).toBe('done'); expect(asked.sort()).toEqual([ROOT, ROOT + 'kit.glb']); expect(await w.text('./')).toBe('첫 화면 2'); expect(await w.text('same.js')).toBe('같음');
  expect([...stores.keys()].sort()).toEqual(['offline-models', 'offline:game:state', 'offline:game:v2']);
});
test('받다가 끊기거나 내용이 다르면 쓰던 버전이 남고, 다시 누르면 이어서 받는다', async () => {
  const { server, net, heard, worker } = await first(); server.set(ROOT, '첫 화면 2'); const w = await worker('v2'); await w.fire('install');
  net.on = false; await w.fire('message', { data: 'update' }); expect(heard.at(-1)!.type).toBe('fail'); expect(await w.text('./')).toBe('첫 화면 1');
  net.on = true; server.set(ROOT, '아직 옛 파일'); await w.fire('message', { data: 'update' }); expect(heard.at(-1)!.type).toBe('fail'); expect(await w.text('./')).toBe('첫 화면 1');
  server.set(ROOT, '첫 화면 2'); await w.fire('message', { data: 'update' }); expect(heard.at(-1)!.type).toBe('done'); expect(await w.text('./')).toBe('첫 화면 2');
});
test('다른 게임이 담은 것은 건드리지 않고, 예전 방식으로 담은 것은 치운다', async () => {
  const b = browser(); b.server.set(ROOT, '새것').set('https://m.test/pose', '인식'); for (const k of ['offline:other:v9', 'old-1']) b.stores.set(k, new Map());
  const w = await b.worker('v1', 'old-'); await w.fire('install'); expect([...b.stores.keys()].sort()).toEqual(['offline-models', 'offline:game:state', 'offline:game:v1', 'offline:other:v9']);
});
