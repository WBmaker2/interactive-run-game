import '@fontsource/jua/korean-400.css'; import '@fontsource/jua/latin-400.css';
import '@fontsource/black-han-sans/korean-400.css'; import '@fontsource/black-han-sans/latin-400.css';
import './style.css';
import { Avatar } from './avatar';
import * as audio from './audio';
import { ACTION, LEVELS, SPRINT, applyVerdict, buildCourse, judge, poseDeck, newTally, stars, type Action, type Obstacle, type Pace, type Verdict } from './course';
import { flipArms, MotionTracker, newState, POSES, T, zeroPoses, type PoseDef, type Lane, type PoseName } from './motion';
import { PoseCamera } from './pose';
import { drawPoseFigure, Kit, World, type ViewMode } from './world';

const $ = <E extends HTMLElement = HTMLElement>(s: string) => document.querySelector<E>(s)!;
const store = { get: (k: string, d: string) => localStorage.getItem(k) ?? d, set: (k: string, v: string) => localStorage.setItem(k, v) };
const testVideo = import.meta.env.DEV ? new URLSearchParams(location.search).get('video') : null;

const cam = new PoseCamera(), tracker = new MotionTracker(), kit = new Kit();
let world: World, avatar: Avatar;
let mode: 'title' | 'setup' | 'intro' | 'count' | 'play' | 'paused' | 'result' | 'final' = 'title';
let input: 'cam' | 'keys' = 'cam';
let view = store.get('view', 'avatar') as ViewMode, pace = store.get('pace', 'normal') as Pace, hideRoom = store.get('hideRoom', '0') === '1';
let level = 0, course = buildCourse(LEVELS[0], 'normal', 1), dist = 0, tally = newTally(), total = 0, clock = 0;
let pending: { ob: Obstacle; tc: number }[] = [], nextOb = 0, cueFor = -1, jumpT = -1, jumpSeen = -1e9, px = 0, lostSince = 0, gestureHold = 0, gestureArmed = false;
let primary: (() => void) | null = null, countTimer = 0, startCounts = { jumps: 0, squats: 0, steps: 0, punches: 0 };
let frames = { t: 0, n: 0, fps: 0 };

const LABEL: Record<Action, [string, string]> = { jump: ['점프!', '#2f6bff'], duck: ['앉아!', '#a63df5'], left: ['왼쪽!', '#e0357f'], right: ['오른쪽!', '#0f9d6b'], pose: ['포즈!', '#e58a00'], punch: ['펀치!', '#ff5a3c'], run: ['뛰어!', '#d9480f'] };
const nextPose = poseDeck();

// ---------- 동작 그림 ----------
function icon(a: Action, color = '#1c2250', pose: PoseName = 'Y', flip = false) {
  const P: Record<string, string> = {
    run: 'M52 34L46 58M46 58L60 70L52 88M46 58L36 74L20 72M51 38L64 50L74 42M51 38L38 46L32 58', jump: 'M50 32V54M50 54L34 62L40 78M50 54L66 62L60 78M50 37L32 24M50 37L68 24M26 92H74',
    duck: 'M50 48V68M50 68L30 66L34 88M50 68L70 66L66 88M50 53L34 60M50 53L66 60', left: 'M84 50H22M44 26L20 50L44 74', right: 'M16 50H78M56 26L80 50L56 74', punch: 'M40 36L36 60M36 60L48 74L46 90M36 60L26 74L16 88M40 40L76 38M40 41L52 54L58 46',
  };
  if (a === 'pose') {
    const d: PoseDef = POSES[pose], [ru, rf, lu, lf] = flip ? flipArms(d.arms) : d.arms, k0 = flip ? -1 : 1;
    const legs = d.legs === 'wide' ? 'M50 60L26 88M50 60L74 88' : d.legs === 'up' ? `M50 60V90M50 60L${50 + k0 * 20} 62L${50 + k0 * 14} 78` : 'M50 60L38 88M50 60L62 88'; const arm = (k: number, u: number, f: number) => { const x = 50 + k * (6 + Math.cos(u / 57.3) * 16), y = 38 - Math.sin(u / 57.3) * 16; return `M${50 + k * 4} 38L${x} ${y}L${x + k * Math.cos(f / 57.3) * 16} ${y - Math.sin(f / 57.3) * 16}`; };
    P.pose = `M50 36V60${legs}${arm(1, ru, rf)}${arm(-1, lu, lf)}`;
  }
  const head: Record<string, [number, number]> = { run: [55, 22], jump: [50, 20], duck: [50, 36], punch: [43, 24], pose: [50, 24] }, h = head[a];
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><path d="${P[a]}" fill="none" stroke="${color}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>${h ? `<circle cx="${h[0]}" cy="${h[1]}" r="9.5" fill="${color}"/>` : ''}</svg>`;
}

// ---------- 화면 ----------
function screen(html: string, center = true, onPrimary: (() => void) | null = null) {
  const s = $('#screen'); s.className = center ? 'center' : ''; s.innerHTML = html; s.scrollTop = 0;
  primary = onPrimary; gestureHold = 0; gestureArmed = false;
  s.querySelector('[data-go]')?.addEventListener('click', () => onPrimary?.());
}
function seg<Tv extends string>(name: string, label: string, options: [Tv, string][], value: Tv, set: (v: Tv) => void) {
  setTimeout(() => document.querySelectorAll<HTMLButtonElement>(`[data-seg=${name}] button`).forEach((b) => (b.onclick = () => {
    set(b.value as Tv); document.querySelectorAll(`[data-seg=${name}] button`).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  })));
  return `<div class="opt"><span>${label}</span><div class="seg" data-seg="${name}">${options.map(([v, t]) => `<button value="${v}" aria-pressed="${v === value}">${t}</button>`).join('')}</div></div>`;
}
const VIEWS: [ViewMode, string][] = [['avatar', '3D 캐릭터'], ['me', '내 모습 합성'], ['fps', '1인칭 시점']];
async function setView(v: ViewMode) { view = v; store.set('view', v); await syncMasks(); tools(); }
async function syncMasks() { await cam.setMasks(input === 'cam' && (view === 'me' || hideRoom)); }

function title() {
  mode = 'title'; dist = 0; world.setTheme(0); world.setCourse([]); hudOn(false); audio.stopMusic();
  const best = store.get('best', '');
  screen(`<section class="title"><h1>하늘길 달리기</h1>
    <p class="lead">웹캠 앞에서 뛰고, 앉고, 피하세요. 화면 속 캐릭터가 내 동작을 그대로 따라 합니다.</p>
    <div class="row"><button class="btn main" data-go>웹캠으로 시작</button><button class="btn" id="kb">키보드로 해보기</button></div>
    ${seg('view', '내 모습을 보여 주는 방식', VIEWS, view, (v) => void setView(v))}
    ${seg<Pace>('pace', '빠르기', [['easy', '천천히'], ['normal', '보통'], ['fast', '빠르게']], pace, (v) => { pace = v; store.set('pace', v); })}
    ${best ? `<p class="lead" style="margin:20px 0 0">최고 점수 ${Number(best).toLocaleString()}점</p>` : ''}</section>`, false, () => void setup());
  $('#kb').onclick = () => { audio.unlock(); input = 'keys'; tracker.state = newState(); tracker.state.visible = true; if (view === 'me') void setView('avatar'); total = 0; intro(0); };
}

async function setup() {
  audio.unlock(); mode = 'setup'; input = 'cam'; tracker.resetCalibration();
  screen(`<section class="panel setup"><div class="cam"><canvas id="setcam" width="640" height="480"></canvas></div><div>
    <h2>준비 자세</h2><p id="msg">카메라와 동작 인식을 준비하고 있어요.</p><div class="meter"><i id="cal"></i></div>
    <p>머리부터 발끝까지 보이도록 2~3m 떨어져 주세요. 무릎까지만 보여도 할 수 있어요.</p>
    <div class="opt" id="devs" hidden><span>카메라 선택</span><select></select></div>
    <div class="row" style="margin-top:20px"><button class="btn" id="back">처음으로</button></div>
    <p class="hint">카메라 영상은 이 컴퓨터 안에서만 분석하고 저장하지 않습니다.</p></div></section>`);
  $('#back').onclick = () => { cam.stop(); title(); };
  try {
    await cam.open(store.get('camera', '') || undefined, testVideo).catch((e) => { if (store.get('camera', '')) { store.set('camera', ''); return cam.open(); } throw e; });
    if (mode !== 'setup') return cam.stop();
    void listCameras();
  } catch (e) {
    const n = (e as DOMException).name;
    return fail(n === 'NotAllowedError' ? '카메라 사용이 막혀 있어요. 주소창의 카메라 아이콘에서 허용한 뒤 다시 시도해 주세요.' : n === 'NotFoundError' ? '연결된 웹캠을 찾지 못했어요. 웹캠을 연결한 뒤 다시 시도해 주세요.' : '카메라를 열지 못했어요. 다른 앱이 카메라를 쓰고 있다면 종료한 뒤 다시 시도해 주세요.');
  }
  try { await cam.loadModel(); await syncMasks(); } catch (e) { console.error(e); fail('동작 인식 모델을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.'); }
}
function fail(msg: string) {
  if (mode !== 'setup') return;
  const m = $('#msg'); m.className = 'err'; m.textContent = msg;
  const b = document.createElement('button'); b.className = 'btn main'; b.textContent = '다시 시도'; b.onclick = () => void setup(); $('#back').before(b);
}
async function listCameras() {
  const list = await cam.devices(), box = document.querySelector<HTMLElement>('#devs'); if (!box || list.length < 2) return;
  const s = box.querySelector('select')!; box.hidden = false;
  const now = (cam.video.srcObject as MediaStream | null)?.getVideoTracks()[0]?.getSettings().deviceId;
  list.forEach((d, i) => s.add(new Option(d.label || `카메라 ${i + 1}`, d.deviceId, false, d.deviceId === now)));
  s.onchange = () => { store.set('camera', s.value); tracker.resetCalibration(); void cam.open(s.value); };
}

function intro(i: number) {
  mode = 'intro'; level = i; const lv = LEVELS[i]; hudOn(false); world.setTheme(lv.theme); world.setCourse([]); dist = 0;
  const acts: Action[] = ['run', ...new Set(lv.kinds.map((k) => ACTION[k]))], fresh = new Set(i ? lv.fresh.map((k) => ACTION[k]) : []);
  const before = new Set<Action>(LEVELS.slice(0, i).flatMap((l) => l.kinds.map((k) => ACTION[k])));
  const keyName: Record<Action, string> = { run: '스페이스 연타', jump: '↑', duck: '↓', left: '←', right: '→', pose: 'D', punch: 'F' };
  const name: Record<Action, string> = { run: '제자리 뛰기', jump: '점프', duck: '앉기', left: '왼쪽으로', right: '오른쪽으로', pose: '모양 따라 하기', punch: '펀치' };
  screen(`<section class="panel"><h2>${i + 1}단계 ${lv.name}</h2><p>${lv.sub}. 화살표 길에서는 제자리에서 힘껏 뛰어요.</p>
    <div class="moves">${acts.map((a) => `<div class="move ${fresh.has(a) && !before.has(a) ? 'new' : ''}">${icon(a)}${name[a]}${input === 'keys' ? ` (${keyName[a]})` : ''}</div>`).join('')}</div>
    <div class="row"><button class="btn main" data-go>출발</button><button class="btn" id="home">처음으로</button></div>
    ${input === 'cam' ? '<p class="hint">양손을 번쩍 들고 잠깐 기다려도 출발합니다.</p>' : ''}</section>`, true, () => play(i));
  $('#home').onclick = () => { cam.stop(); title(); };
}

function play(i: number) {
  level = i; const lv = LEVELS[i]; course = buildCourse(lv, pace, (Math.random() * 1e9) | 0, nextPose); tally = newTally(); dist = 0; clock = 0; nextOb = 0; pending = []; cueFor = -1;
  const s = tracker.state; startCounts = { jumps: s.jumps, squats: s.squats, steps: s.steps, punches: s.punches };
  world.setTheme(lv.theme); world.setCourse(course.obstacles); screen(''); hudOn(true); $('#stage').textContent = `${i + 1}단계`; drawScore();
  countdown(() => audio.startMusic(i));
}
function countdown(then?: () => void) {
  mode = 'count'; let n = 3; clearInterval(countTimer);
  const tick = () => { if (n > 0) { $('#count').textContent = String(n--); audio.sfx.count(false); } else { clearInterval(countTimer); $('#count').textContent = ''; audio.sfx.count(true); mode = 'play'; lostSince = 0; then?.(); } };
  tick(); countTimer = window.setInterval(tick, 750);
}
function pause(msg = '잠깐 쉬는 중') {
  if (mode !== 'play' && mode !== 'count') return;
  clearInterval(countTimer); $('#count').textContent = ''; mode = 'paused'; audio.stopMusic();
  const go = () => { screen(''); countdown(() => audio.startMusic(level)); };
  screen(`<section class="panel" style="max-width:560px"><h2>${msg}</h2><p>${input === 'cam' ? '준비되면 양손을 번쩍 들거나 단추를 눌러 주세요.' : '준비되면 단추를 누르거나 스페이스 키를 눌러 주세요.'}</p><div class="row" style="margin-top:22px"><button class="btn main" data-go>이어서 하기</button><button class="btn" id="home">그만하기</button></div></section>`, true, go);
  $('#home').onclick = () => { cam.stop(); title(); };
}
function finishLevel() {
  mode = 'result'; audio.stopMusic(); audio.sfx.clear(); hudOn(false); total += tally.score;
  const n = stars(tally), s = tracker.state, last = level === LEVELS.length - 1;
  for (let k = 0; k < 3; k++) world.burst(world.player.position.clone().setY(2.4), 40);
  const go = () => (last ? finale() : intro(level + 1));
  screen(`<section class="panel"><h2>${level + 1}단계 완주!</h2><div class="stars" aria-label="별 ${n}개">${'<b>★</b>'.repeat(n)}${'★'.repeat(3 - n)}</div>
    <div class="stats"><div>점수<strong>${tally.score.toLocaleString()}</strong></div><div>완벽<strong>${tally.perfect}</strong></div><div>좋아요<strong>${tally.good}</strong></div><div>아쉬움<strong>${tally.miss}</strong></div><div>최고 콤보<strong>${tally.best}</strong></div>
    <div>점프<strong>${s.jumps - startCounts.jumps}회</strong></div><div>앉기<strong>${s.squats - startCounts.squats}회</strong></div>${input === 'cam' ? `<div>발걸음<strong>${s.steps - startCounts.steps}보</strong></div>` : ''}</div>
    <div class="row"><button class="btn main" data-go>${last ? '최종 결과 보기' : '다음 단계'}</button><button class="btn" id="again">다시 하기</button></div>${input === 'cam' ? '<p class="hint">양손을 번쩍 들어도 넘어갑니다. 숨을 고르고 천천히 하세요.</p>' : ''}</section>`, true, go);
  $('#again').onclick = () => { total -= tally.score; play(level); };
}
function finale() {
  mode = 'final'; const best = Math.max(total, Number(store.get('best', '0'))), fresh = total >= best && total > 0; store.set('best', String(best));
  screen(`<section class="panel"><h2>${fresh ? '최고 기록이에요!' : '모든 단계를 완주했어요!'}</h2><div class="stats"><div>이번 점수<strong>${total.toLocaleString()}</strong></div><div>최고 점수<strong>${best.toLocaleString()}</strong></div></div><p>가볍게 걸으면서 숨을 고르고, 다리와 어깨를 쭉 늘려 주세요.</p><div class="row" style="margin-top:22px"><button class="btn main" data-go>처음으로</button></div></section>`, true, () => { cam.stop(); title(); });
}
function hudOn(on: boolean) { $('#hud').hidden = !on; $('#cue').className = ''; tools(); }
function tools() {
  const t = $('#tools'), on = !$('#hud').hidden; t.innerHTML = '';
  if (!on) return;
  const add = (s: string, f: () => void) => { const b = document.createElement('button'); b.textContent = s; b.onclick = () => { f(); b.blur(); }; t.append(b); };
  add('잠깐 멈춤', () => pause());
  const usable = VIEWS.filter(([v]) => input === 'cam' || v !== 'me');
  add(`시점: ${VIEWS.find(([v]) => v === view)![1]}`, () => void setView(usable[(usable.findIndex(([v]) => v === view) + 1) % usable.length][0]));
  if (input === 'cam') add(hideRoom ? '방 배경: 숨김' : '방 배경: 보임', () => { hideRoom = !hideRoom; store.set('hideRoom', hideRoom ? '1' : '0'); void syncMasks(); tools(); });
  add(audio.muted ? '소리: 꺼짐' : '소리: 켜짐', () => { audio.setMuted(!audio.muted); tools(); });
}
function drawScore() { $('#score strong').textContent = tally.score.toLocaleString(); $('#combo').textContent = tally.combo > 1 ? `${tally.combo} 콤보` : ''; }
function pop(text: string, color: string) { const p = $('#pop'); p.textContent = text; p.style.color = color; p.className = ''; void p.offsetWidth; p.className = 'on'; }

// ---------- 키보드 (웹캠 없이 해보기) ----------
const keys = new Set<string>();
addEventListener('keydown', (e) => {
  if (e.repeat) return; keys.add(e.code);
  if (e.code === 'Space' && primary && mode !== 'title' && mode !== 'setup' && document.activeElement?.tagName !== 'BUTTON') { e.preventDefault(); primary(); return; }
  if (e.code === 'Escape' || e.code === 'KeyP') pause();
  if (e.code === 'KeyV' && !$('#hud').hidden) ($('#tools').children[1] as HTMLButtonElement).click();
  if (input !== 'keys' || mode !== 'play') return;
  const s = tracker.state, now = performance.now();
  if (e.code === 'ArrowUp' && !s.airborne) { s.airborne = true; s.jumpAt = now; s.jumps++; }
  if (e.code === 'ArrowDown') s.squats++;
  if (e.code === 'Space') { e.preventDefault(); s.steps++; s.stepAt = now; s.stepSide = s.stepSide === 'R' ? 'L' : 'R'; }
  if (e.code === 'KeyF') { s.punchAt = now; s.punchSide = s.punchSide === 'R' ? 'L' : 'R'; s.punches++; }
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
function keyMotion(now: number) {
  const s = tracker.state; s.t = now; s.visible = true;
  if (s.airborne && now - s.jumpAt > 520) s.airborne = false;
  s.duck = keys.has('ArrowDown'); s.lane = ((keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0)) as Lane; s.offset = s.lane; s.run = 0.4;
  s.poses = zeroPoses(keys.has('KeyD') ? 1 : 0); tracker.record();
}

// ---------- 거울 화면 ----------
const BONES = [[11, 12], [11, 23], [12, 24], [23, 24], [11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28]];
function drawMirror(c: HTMLCanvasElement, guide: boolean) {
  const g = c.getContext('2d')!, w = c.width, h = c.height, v = cam.video, s = tracker.state; if (!v.videoWidth) return;
  const k = Math.max(w / v.videoWidth, h / v.videoHeight), dw = v.videoWidth * k, dh = v.videoHeight * k, ox = (w - dw) / 2, oy = (h - dh) / 2;
  g.clearRect(0, 0, w, h);
  if (hideRoom && cam.cutoutVersion && !guide) { const bg = g.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#2f6bff'); bg.addColorStop(1, '#19b7a6'); g.fillStyle = bg; g.fillRect(0, 0, w, h); g.drawImage(cam.cutout, ox, oy, dw, dh); }
  else { g.save(); g.translate(w, 0); g.scale(-1, 1); g.drawImage(v, ox, oy, dw, dh); g.restore(); }
  const b = tracker.base, a = cam.aspect;
  if (b && !guide) { // 왼쪽·가운데·오른쪽 자리 안내선
    g.strokeStyle = 'rgb(255 255 255 / .75)'; g.setLineDash([8, 8]); g.lineWidth = 3;
    for (const x of [-0.55, 0.55]) { const X = ox + (0.5 + (b.x + x * b.torso) / a) * dw; g.beginPath(); g.moveTo(X, 0); g.lineTo(X, h); g.stroke(); }
    g.setLineDash([]);
  }
  if (guide) { g.strokeStyle = 'rgb(255 210 63 / .8)'; g.lineWidth = 3; g.setLineDash([10, 8]); g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke(); g.setLineDash([]); }
  if (guide && !cam.landmarks) { g.strokeStyle = g.fillStyle = 'rgb(255 210 63 / .7)'; drawPoseFigure(g, 'T', w / 2, h * 0.95, h * 0.38, 0.7); }
  const lm = cam.landmarks; if (!lm) return;
  const P = (i: number) => [ox + (1 - lm[i].x) * dw, oy + lm[i].y * dh] as const, hot = s.airborne || s.duck || s.lane !== 0;
  g.lineCap = 'round';
  for (const [col, lw] of [['#1c2250', w / 48], [hot ? '#ffd23f' : '#3ff0d8', w / 90]] as const) {
    g.strokeStyle = col; g.lineWidth = lw; g.beginPath();
    for (const [p, q] of BONES) if (Math.min(lm[p].visibility, lm[q].visibility) > 0.4) { g.moveTo(...P(p)); g.lineTo(...P(q)); }
    g.stroke();
  }
}
const statusText = () => { const s = tracker.state; return !cam.landmarks ? '화면 안으로 들어와 주세요' : s.airborne ? '점프!' : s.duck ? '앉기' : s.lane ? (s.lane < 0 ? '왼쪽' : '오른쪽') : performance.now() - s.punchAt < 400 ? '펀치!' : s.run > 0.3 ? '달리는 중' : '서 있는 중'; };

// ---------- 매 프레임 ----------
let last = performance.now();
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  frames.n++; if (now - frames.t > 1000) { frames = { t: now, n: 0, fps: frames.n * 1000 / (now - frames.t) }; document.documentElement.dataset.fps = frames.fps.toFixed(0); }
  const st = tracker.state;
  if (input === 'cam' && cam.ready && mode !== 'title' && cam.detect(now)) {
    if (mode === 'setup') {
      const p = tracker.calibrate(cam.landmarks, cam.aspect, now), m = $('#msg');
      $('#cal').style.width = `${p * 100}%`; drawMirror($('#setcam'), true);
      m.textContent = !cam.landmarks ? '카메라 앞에 서 주세요.' : tracker.offCenter ? `화면 가운데로 와 주세요. ${tracker.offCenter > 0 ? '왼쪽' : '오른쪽'}으로 조금만 움직이면 돼요.` : p > 0 ? '좋아요, 그대로 가만히 있어 주세요.' : '몸이 잘 보이게 서서 잠깐 멈춰 주세요.';
      if (p >= 1) { audio.sfx.good(); total = 0; intro(0); }
    } else tracker.update(cam.landmarks, cam.world, cam.aspect, now);
  } else if (mode === 'setup' && cam.video.readyState >= 2 && !cam.ready) drawMirror($('#setcam'), true);
  if (input === 'keys') keyMotion(now);
  if (input === 'cam' && !st.visible) { st.airborne = false; st.duck = false; }

  const mir = $('#mirror'), showMirror = input === 'cam' && !['title', 'setup'].includes(mode); mir.hidden = !showMirror;
  if (showMirror) { drawMirror($('#mir'), false); mir.lastElementChild!.textContent = statusText(); }

  // 양손 번쩍: 멀리 서서도 다음으로 넘어가기
  if (input === 'cam' && primary && ['intro', 'result', 'paused', 'final'].includes(mode) && cam.landmarks) {
    if (st.poses.Y < 0.3) gestureArmed = true;
    gestureHold = gestureArmed && st.poses.Y > 0.6 ? gestureHold + dt : 0;
    const b = document.querySelector<HTMLElement>('[data-go]'); if (b) b.style.background = gestureHold ? `linear-gradient(90deg, var(--teal) ${gestureHold * 90}%, var(--sun) 0)` : '';
    if (gestureHold > 1.1) { audio.sfx.good(); primary(); }
  }

  if (st.jumpAt !== jumpSeen) { jumpSeen = st.jumpAt; if (mode === 'play') { jumpT = 0; audio.sfx.jump(); } }
  if (jumpT >= 0) { jumpT += dt; if (jumpT > 0.68) jumpT = -1; }
  const arc = jumpT >= 0 ? 4 * 1.2 * (jumpT / 0.68) * (1 - jumpT / 0.68) : 0;
  const jumpY = Math.max(arc, input === 'cam' && st.airborne ? st.rise * 0.5 : 0);

  if (mode === 'play') {
    clock += dt * 1000; dist += course.speed * dt;
    if (input === 'cam') { if (!cam.landmarks) { lostSince ||= now; if (now - lostSince > 1800) pause('화면 안으로 들어와 주세요'); } else lostSince = 0; }
    stepCourse(now);
  }
  const off = Math.sign(st.offset) * Math.max(0, Math.abs(st.offset) - T.dead); // 가운데 근처의 작은 흔들림은 무시
  const targetX = Math.max(-2.1, Math.min(2.1, off * 2.6)); px += ((mode === 'play' || mode === 'count' ? targetX : 0) - px) * (1 - Math.exp(-dt * 14));
  const menu = ['title', 'setup', 'intro', 'result', 'final'].includes(mode), moving = mode === 'play';
  avatar.update({ world: input === 'cam' && mode !== 'title' && mode !== 'setup' ? cam.world : null, run: st.run, airborne: st.airborne || jumpT >= 0, duck: st.duck, jumpY, dt, keys: input === 'keys', punch: st.punchAt, punchSide: st.punchSide, running: moving || mode === 'title', cadence: st.cadence, stepAt: st.stepAt, stepSide: st.stepSide, armPose: input === 'keys' && keys.has('KeyD') ? keyArms() : null });
  avatar.group.position.y = 0.02;
  if (view === 'me' && input === 'cam') world.updateMe(cam.cutout, tracker.base, cam.aspect, px, st.offset, Math.max(0, jumpY - st.rise * 0.56));
  world.update({ dist, dt: mode === 'paused' ? 0 : dt, time: now / 1000, px, jumpY, bodyH: view === 'fps' ? (st.duck ? 0.25 : 0.85) : avatar.height, view, speed: moving ? course.speed : 0, menu });
}
const keyArms = () => { const o = upcoming(), a = POSES[o?.pose ?? 'Y'].arms; return o?.flip ? flipArms(a) : a; };
const upcoming = () => course.obstacles.find((o) => !o.verdict && o.d > dist - 1);

let lastSteps = 0;
function stepCourse(now: number) {
  const sp = course.speed, stepped = tracker.state.steps - lastSteps; lastSteps = tracker.state.steps;
  const zone = course.obstacles.find((o) => o.kind === 'sprint' && !o.verdict && dist >= o.start! && dist <= o.d);
  if (zone && stepped > 0) { zone.count = Math.min(SPRINT.perfect, zone.count! + stepped); audio.sfx.step(zone.count); }
  while (nextOb < course.obstacles.length && (course.obstacles[nextOb].start ?? course.obstacles[nextOb].d) - dist < sp * 1.0) { const ob = course.obstacles[nextOb++]; pending.push({ ob, tc: now + ((ob.d - dist) / sp) * 1000 }); }
  for (const p of pending) {
    p.tc = p.ob.d > dist ? now + ((p.ob.d - dist) / sp) * 1000 : p.tc; // 프레임이 밀려도 통과 시각을 정확히
    const v = judge(p.ob, p.tc, now, tracker.history, tracker.state.punchAt);
    if (v) { p.ob.verdict = v; settle(p.ob, v); }
  }
  pending = pending.filter((p) => !p.ob.verdict);
  const up = upcoming(), cue = $('#cue');
  if (up && (up.start ?? up.d) - dist < sp * 1.75) {
    if (cueFor !== up.id) { cueFor = up.id; const a = ACTION[up.kind], [t, c] = LABEL[a]; cue.innerHTML = icon(a, '#fff', up.pose, up.flip) + (up.pose ? POSES[up.pose].label : a === 'run' ? `${t}<div class="dots">${'<i></i>'.repeat(SPRINT.perfect)}</div>` : t); cue.style.background = c; cue.className = 'on'; audio.sfx.cue(); }
    if (up.kind === 'sprint') cue.querySelectorAll('.dots i').forEach((d, i) => d.classList.toggle('on', i < up.count!));
  } else if (cue.className) cue.className = '';
  const p = Math.min(1, dist / course.length) * 100; $('#fill').style.width = `${p}%`; $('#runner').style.left = `${p}%`; $('#run b').style.width = `${tracker.state.run * 100}%`;
  if (dist >= course.length) finishLevel();
}
function settle(ob: Obstacle, v: Verdict) {
  const gain = applyVerdict(tally, v, tracker.state.run); drawScore(); world.resolve(ob, v);
  if (v === 'miss') { audio.sfx.miss(); pop('아쉬워요', '#ffffff'); return; }
  if (ob.kind === 'bot') audio.sfx.punch();
  if (v === 'perfect') { audio.sfx.perfect(tally.combo); pop(`완벽! +${gain}`, '#ffd23f'); world.burst(world.player.position.clone().setY(1.6), 16); }
  else { audio.sfx.good(); pop(`좋아요 +${gain}`, '#7df5df'); }
}

document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
if (import.meta.env.DEV) Object.assign(window, { __game: { audio, cam, tracker, get mode() { return mode; }, get dist() { return dist; }, set dist(v) { dist = v; }, get course() { return course; }, get tally() { return tally; }, get px() { return px; }, intro, play, title, setView, get world() { return world; } } });

(async () => {
  try {
    await kit.load(); world = new World($<HTMLCanvasElement>('#gl'), kit); avatar = new Avatar(kit); world.player.add(avatar.group);
    addEventListener('resize', () => world.resize()); world.resize(); title(); requestAnimationFrame(frame);
  } catch (e) { console.error(e); screen('<section class="panel"><h2>3D 화면을 열지 못했어요</h2><p>브라우저 설정에서 하드웨어 가속을 켠 뒤 새로 고침해 주세요.</p></section>'); }
})();
