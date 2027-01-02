/* 인터넷 없이 하기와 새 버전 받기. 여섯 사이트(게임 다섯 개와 허브)가 같은 파일을 씁니다. 빌드할 때(vite.offline.ts) 아래 값이 채워집니다.
 * 담아 둔 버전을 늘 그대로 열고, 새로 배포된 버전은 사용자가 단추를 눌렀을 때만(src/offline.ts) 받아서 바꿉니다. */
const FILES = __FILES__, MODELS = __MODELS__, GAME = __GAME__, VERSION = __VERSION__, OLD = __OLD__;
const HEAD = `offline:${GAME}:`, STATE = HEAD + 'state', BOX = 'offline-models', TOTAL = FILES.reduce((n, f) => n + f[2], 0);
const scope = new URL(self.registration.scope);

/** 지금 여는 버전. 다 받은 뒤에만 바뀝니다. */
const current = async () => { const r = await (await caches.open(STATE)).match('current'); return r ? r.text() : ''; };
const sha = async (b) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map((x) => x.toString(16).padStart(2, '0')).join('');

async function read(r, step) {
  if (!r.ok) throw new Error(`${r.status} ${r.url}`);
  const parts = [], body = r.body.getReader(); for (;;) { const { done, value } = await body.read(); if (done) break; parts.push(value); step?.(value.length); }
  return new Blob(parts).arrayBuffer();
}
/** 내용 번호가 맞는 파일만 담습니다. 전에 담은 것과 내용이 같으면 다시 받지 않습니다. */
async function put(box, olds, [path, hash, size], step) {
  for (const c of olds) { const r = await c.match(path), b = r && (await r.arrayBuffer()); if (b && (await sha(b)) === hash) { if (c !== box) await box.put(path, new Response(b, { headers: { 'content-type': r.headers.get('content-type') ?? 'application/octet-stream' } })); return step(size); } }
  for (const fresh of [false, true]) { // 브라우저나 중간 서버에 옛 파일이 남아 있으면 한 번 더, 새것으로 받습니다.
    let got = 0; const r = await fetch(fresh ? `${path}?v=${hash}` : path, { cache: fresh ? 'no-store' : 'default' }), type = r.headers.get('content-type') ?? 'application/octet-stream';
    const b = await read(r, (n) => { got += n; step(n); }).catch((e) => { if (fresh) throw e; return null; });
    if (b && (await sha(b)) === hash) return box.put(path, new Response(b, { headers: { 'content-type': type } }));
    step(-got);
  }
  throw new Error(`내용이 다름: ${path}`);
}
let job = null;
/** 이 버전을 모두 받고 나서 바꿉니다. 중간에 실패하면 쓰던 버전이 그대로 남고, 받은 파일은 다음에 이어서 씁니다. */
const download = () => (job ??= (async () => {
  const name = HEAD + VERSION, mine = (k) => (k.startsWith(HEAD) && k !== STATE) || (!!OLD && k.startsWith(OLD)), box = await caches.open(name);
  const olds = [box, ...(await Promise.all((await caches.keys()).filter((k) => mine(k) && k !== name).map((k) => caches.open(k))))];
  let done = 0, told = -1; const step = (n) => { done += n; const p = Math.max(0, Math.min(99, Math.floor((done / TOTAL) * 100))); if (p !== told) { told = p; void tell({ type: 'progress', percent: p }); } };
  const queue = [...FILES]; await Promise.all(Array.from({ length: 6 }, async () => { for (let f; (f = queue.shift()); ) await put(box, olds, f, step); }));
  await (await caches.open(STATE)).put('current', new Response(VERSION));
  for (const k of await caches.keys()) if (mine(k) && k !== name) await caches.delete(k);
})().finally(() => { job = null; }));

let extra = null;
/** 인식 모델은 여러 게임이 함께 씁니다. */
const models = () => (extra ??= (async () => { const box = await caches.open(BOX); for (const u of MODELS) if (!(await box.match(u))) { const r = (await caches.match(u)) ?? (await fetch(u)); if (r.ok) await box.put(u, r); } })().finally(() => { extra = null; }));
const hasModels = async () => { const box = await caches.open(BOX); for (const u of MODELS) if (!(await box.match(u))) return false; return true; };

const tell = async (m) => { for (const c of await self.clients.matchAll({ includeUncontrolled: true })) if (new URL(c.url).pathname.startsWith(scope.pathname)) c.postMessage({ offline: true, ...m }); };
const status = async () => { const now = await current(); return { type: 'status', current: now, latest: VERSION, ready: !!now && (await hasModels()) }; };

self.addEventListener('install', (e) => e.waitUntil((async () => {
  if (!(await current())) { await models().catch(() => {}); await download(); } // 처음 한 번만 저절로 받습니다.
  await self.skipWaiting(); // 여기서 바뀌는 것은 이 파일뿐입니다. 게임은 여전히 담아 둔 버전으로 열립니다.
})()));
self.addEventListener('activate', (e) => e.waitUntil((async () => { await self.clients.claim(); await tell(await status()); })()));
self.addEventListener('message', (e) => e.waitUntil((async () => {
  if (e.data === 'status') { const s = await status(); await tell(s); if (s.current && !s.ready) { await models().catch(() => {}); await tell(await status()); } }
  if (e.data === 'update') { try { await download(); await models().catch(() => {}); await tell(await status()); e.source?.postMessage({ offline: true, type: 'done' }); } catch (err) { console.warn(err); e.source?.postMessage({ offline: true, type: 'fail' }); } }
})()));

self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url); if (r.method !== 'GET' && r.method !== 'HEAD') return;
  if (MODELS.includes(u.href) && r.method === 'GET') return e.respondWith((async () => {
    const box = await caches.open(BOX), old = await box.match(u.href); if (old) return old;
    const got = await fetch(r); if (got.ok && got.type !== 'opaque') e.waitUntil(box.put(u.href, got.clone()).catch(() => {})); return got;
  })());
  if (u.origin !== scope.origin || !u.pathname.startsWith(scope.pathname)) return;
  const path = u.pathname.slice(scope.pathname.length); if (path === 'sw.js') return;
  e.respondWith((async () => {
    const c = await current().then(async (now) => now && (await caches.open(HEAD + now)).match(path === '' || path === 'index.html' ? './' : scope.pathname + path)).catch(() => null);
    return c ? (r.method === 'HEAD' ? new Response(null, { headers: c.headers }) : c) : fetch(r);
  })());
});
