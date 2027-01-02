/** 인터넷 없이 하기의 안내와 새 버전 알림. 파일을 담고 바꾸는 일은 서비스 워커(src/sw.js)가 합니다. 여섯 사이트가 같은 파일을 씁니다. */
type News = { offline?: true; type: 'status'; current: string; latest: string; ready: boolean } | { offline?: true; type: 'progress'; percent: number } | { offline?: true; type: 'done' } | { offline?: true; type: 'fail' };
/** 새 버전이 나왔는지 다시 보는 간격(ms) */
const EVERY = 10 * 60e3;
/** 받는 중에 이만큼(ms) 아무 소식이 없으면 실패로 봅니다. */
const SILENT = 45e3;

let note = '', reg: ServiceWorkerRegistration | null = null, started = '', later = '', mode: 'off' | 'ask' | 'load' | 'fail' | 'reload' = 'off', latest = '', percent = 0, watch = 0, box: HTMLElement | null = null, quiet = () => false;
/** 첫 화면의 안내 자리. 준비되면 글이 저절로 바뀝니다. */
export const offlineNote = () => `<span data-offline>${note}</span>`;
function say(t: string) { note = t; document.querySelectorAll('[data-offline]').forEach((e) => { e.textContent = t; }); }

function draw() {
  const show = mode !== 'off' && !(quiet() && (mode === 'ask' || mode === 'reload')); // 노는 동안에는 가리지 않고, 첫 화면으로 돌아오면 보여 줍니다.
  if (!show) { if (box) box.hidden = true; return; }
  if (!box) { box = document.createElement('div'); box.id = 'fresh'; box.setAttribute('role', 'status'); document.body.append(box); box.addEventListener('click', (e) => { const b = (e.target as Element).closest('button'); if (b) press(b.name); }); }
  box.hidden = false; const key = mode + (mode === 'load' ? percent : ''); if (box.dataset.key === key) return; box.dataset.key = key;
  const go = '<button name="go">새 버전으로 업데이트(새로고침)</button>', wait = '<button name="later">나중에</button>';
  box.innerHTML = { off: '', ask: `<p>새 버전이 나왔어요.</p>${go}${wait}`, reload: `<p>새 버전을 받아 두었어요.</p>${go}${wait}`, load: `<p>새 버전을 받고 있어요. ${percent}%</p><progress max="100" value="${percent}"></progress>`, fail: '<p>새 버전을 받지 못했어요. 인터넷 연결을 확인해 주세요. 지금 버전은 그대로 할 수 있어요.</p><button name="go">다시 시도</button><button name="later">나중에</button>' }[mode];
}
function set(m: typeof mode) { mode = m; draw(); }
function alive() { clearTimeout(watch); watch = window.setTimeout(() => { if (mode === 'load') set('fail'); }, SILENT); }
/** 가장 새로운 서비스 워커. 새 버전의 목록은 이쪽이 압니다. */
const worker = () => reg?.waiting ?? reg?.active ?? null;
function press(name: string) {
  if (name === 'later') { later = latest; return set('off'); }
  if (mode === 'reload') return location.reload();
  percent = 0; set('load'); alive();
  void (async () => { reg ??= await navigator.serviceWorker.ready; await look(); const w = worker(); if (w) w.postMessage('update'); else set('fail'); })(); // 알림이 등록보다 먼저 올 수도 있습니다. 그사이 또 배포되었으면 가장 새것을 받습니다.
}
let looking: Promise<unknown> | null = null;
/** 새로 배포된 것이 있는지 서버에 묻고, 있으면 새 서비스 워커가 준비될 때까지 기다립니다. 겹쳐 물으면 끝내 답하지 않는 브라우저가 있어 한 번에 하나만 묻고, 오래 기다리지 않습니다. */
const look = () => (looking ??= Promise.race([ask(), new Promise((ok) => setTimeout(ok, 8000))]).finally(() => { looking = null; }));
async function ask() {
  await reg?.update().catch(() => {}); const w = reg?.installing;
  if (w) await new Promise<void>((ok) => { const see = () => { if (w.state !== 'installing') ok(); }; w.addEventListener('statechange', see); see(); });
}
function hear(m: News) {
  if (m.type === 'progress') { if (mode === 'load') { percent = m.percent; alive(); draw(); } else if (!started) say(`인터넷 없이도 할 수 있게 저장하는 중이에요. ${m.percent}%`); return; }
  if (m.type === 'done') { if (mode === 'load') { if (quiet()) set('reload'); else location.reload(); } return; }
  if (m.type === 'fail') { if (mode === 'load') set('fail'); return; }
  if (!m.current) return;
  started ||= m.current; latest = m.latest; say(m.ready ? '인터넷이 끊겨도 할 수 있어요.' : '');
  if (mode === 'load' || mode === 'fail') return;
  set(m.latest !== m.current ? (m.latest !== later ? 'ask' : 'off') : m.current !== started && m.current !== later ? 'reload' : 'off'); // 다른 창에서 업데이트했으면 새로고침만 하면 됩니다.
}
async function check() { if (!reg || document.visibilityState !== 'visible') return; await look(); worker()?.postMessage('status'); }

/** busy 는 놀이 중인지 알려 줍니다. 그동안에는 알림을 띄우지 않습니다. */
export function startOffline(busy: () => boolean = () => false) {
  // 내 컴퓨터에서 켠 게임은 늘 새로 만든 파일을 열어야 하므로 담아 두지 않습니다.
  if (!import.meta.env.PROD || import.meta.env.MODE === 'artifact' || location.hostname === 'localhost' || !('serviceWorker' in navigator)) return;
  quiet = busy; let last = false; setInterval(() => { const q = quiet(); if (q !== last) { last = q; draw(); } }, 500);
  navigator.serviceWorker.addEventListener('message', (e: MessageEvent<News>) => { if (e.data?.offline) hear(e.data); });
  const begin = () => setTimeout(async () => {
    try { reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }); } catch (e) { return console.warn(e); }
    void check(); setInterval(check, EVERY); addEventListener('online', check); document.addEventListener('visibilitychange', check);
  }, 3000); // 첫 화면을 먼저 다 불러옵니다.
  if (document.readyState === 'complete') begin(); else addEventListener('load', begin);
}
