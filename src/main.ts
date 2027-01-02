import { Awake } from './alive';
import { offlineNote, startOffline } from './offline';
import { disk } from './disk';
import '@fontsource/jua/korean-400.css'; import '@fontsource/jua/latin-400.css';
import '@fontsource/black-han-sans/korean-400.css'; import '@fontsource/black-han-sans/latin-400.css';
import './style.css';
import type * as THREE from 'three';
import * as audio from './audio';
import { ACTION, DRILLS, LEVELS, Tempo, buildCourse, poseDeck, stars, teamGoal, teamQuizGoal, totals, winner, wins, type Action, type Drill, type Obstacle, type Pace, type Round, type Winner } from './course';
import { icon, NAMES, Player, sign } from './player';
import { classLevel, deal, finish, makeGroups, MAX, newClass, nextTurn, parseClass, parseNames, restart, SIZE, standings, started, uneven, type Klass, type Size, type Standing, type Turn } from './klass';
import { Coach, LESSON_IDS, LESSON_LEVELS, LESSON_POSES, novice, STUCK, words, type Lesson } from './lessons';
import { FIT, type PoseName, type Style } from './motion';
import { drillName, drillTip, isStyle, move, STYLE_IDS, STYLES } from './style';
import { Camera } from './pose';
import * as folk from './people';
import { LostCam } from './lost';
import { LOOKS, Quality } from './quality';
import { addDrill, addMoves, addQuiz, addStage, award, BADGE_IDS, BADGES, emptyRecords, MOVES, parseRecords, type Badge } from './records';
import { checkPack, decodePack, encodePack, esc, LIMIT, parseLines, parsePacks, type Item, type Pack } from './pack';
import { buildQuiz, layQuiz, level as quizLevel, PACK_THEME, packQuestions, QUIZ_COUNT, solution, SUBJECT_IDS, SUBJECTS, type Subject } from './quiz';
import * as voice from './say';
import { createRenderer, Kit, type ViewMode } from './world';

const $ = <E extends HTMLElement = HTMLElement>(s: string) => document.querySelector<E>(s)!;
const store = { get: (k: string, d: string) => disk.getItem(k) ?? d, set: (k: string, v: string) => disk.setItem(k, v) };
/** 창을 닫아도 남게 저장했으면 true */
const keep = (k: string, v: unknown, what: string) => { const ok = store.set(k, JSON.stringify(v)); if (!ok) console.warn(`${what} 저장하지 못했어요.`); return ok; };
const testVideo = import.meta.env.DEV ? new URLSearchParams(location.search).get('video') : null;

const cam = new Camera(), kit = new Kit();
let renderer: THREE.WebGLRenderer;
/** 지금 하는 선수들. 혼자 하면 1명, 대결이면 2명(왼쪽, 오른쪽). second 는 처음 대결할 때 만들어 다시 씁니다. */
let players: Player[] = [], second: Player | null = null;
const duo = () => players.length === 2;
let mode: 'title' | 'pick' | 'setup' | 'intro' | 'learn' | 'count' | 'play' | 'paused' | 'result' | 'final' = 'title';
let view = store.get('view', 'avatar') as ViewMode, pace = store.get('pace', 'normal') as Pace, hideRoom = store.get('hideRoom', '0') === '1';
let level = 0, course = buildCourse(LEVELS[0], 'normal', 1), dist = 0;
/** 처음 화면에서 고른 시작 단계, 연습 중인 동작(연습이 아니면 null), 준비 자세까지 마쳤는지 */
let from = 0, drill: Drill | null = null, set = false;
/** 처음 배우기: 준비가 끝나면 시작할지, 지금 배우는 동작의 순서(아니면 null), 이 동작의 장애물에 다시 도전하는 중인지 */
let learn = false, lessonAt: number | null = null, again = false;
/** 따라 하는 동안의 상태. left 는 after 로 넘어가기까지 남은 시간(초) */
let coach: Coach | null = null, left = 0, after: (() => void) | null = null;
const lesson = (): Lesson | null => (lessonAt === null ? null : LESSON_IDS[lessonAt]);
/** 움직임 방식 [혼자 또는 왼쪽 선수, 오른쪽 선수]. 수업에서는 학생마다 따로 기억합니다. */
const styles = ['style0', 'style1'].map((k) => { const v = store.get(k, 'full'); return isStyle(v) ? v : 'full'; }) as [Style, Style];
/** 이름을 골라 혼자 할 때는 그 사람의 방식. 둘이 할 때 왼쪽 선수는 다른 사람일 수 있어 섞지 않습니다. */
const solo = () => (duo() ? undefined : folk.current(people));
const styleOf = (i: number): Style => { const p = solo(); return klass && who ? member(who).style ?? 'full' : p ? p.style ?? 'full' : styles[i]; };
function setStyle(i: number, s: Style) { if (klass && who) { const m = member(who); if (s === 'full') delete m.style; else m.style = s; saveClass(); } else if (solo()) { const p = solo()!; if (s === 'full') delete p.style; else p.style = s; savePeople(); } else { styles[i] = s; store.set(`style${i}`, s); } }
const guides = () => players.filter((p) => STYLES[p.style].guide).map((p) => `<p>${duo() ? `${NAMES[p.id]}: ` : ''}${STYLES[p.style].guide}</p>`).join('');
/** 퀴즈 달리기 중인 과목(아니면 null)과 고른 사람 수 */
let quiz: Subject | 'mine' | null = null, quizWay: '1' | '2' | 'team' = '1';
/** 둘이 협동 중인지, 이번 목표와 단계마다의 목표. 퀴즈는 맞힌 수, 나머지는 점수를 더합니다. */
let team = false, goal = 0, reached = false, goals: number[] = [];
const together = () => players.reduce((n, p) => n + (quiz ? p.tally.perfect + p.tally.good : p.tally.score), 0);
/** 직접 만든 문제 묶음들과, 지금 하는 묶음(quiz 가 'mine' 일 때) */
const PACKS = 'sky-run-quizzes';
let packs = parsePacks(store.get(PACKS, '')), pack: Pack | null = null;
/** 수업용 모드의 명단(아니면 null), 지금 뛰는 사람, 자리를 바꾸도록 기다려 주는 때 */
const CLASS = 'sky-run-class';
let klass: Klass | null = null, who: Turn | null = null, swapUntil = 0;
const quizName = () => (quiz === 'mine' ? pack!.title : SUBJECTS[quiz!].label);
/** 자동 난이도. 대결에서는 두 선수의 빠르기가 같아야 하므로 쓰지 않습니다. */
let auto = store.get('auto', '1') === '1', tempo = new Tempo(), speed = 0;
const adaptive = () => auto && !duo() && !klass && lessonAt === null; // 수업에서는 모두 같은 빠르기로
const stage = () => (lesson() ? LESSON_LEVELS[lesson()!] : quiz === 'mine' ? quizLevel(pack!.title, PACK_THEME) : quiz ? SUBJECTS[quiz].level : drill ? DRILLS[drill].level : klass ? classLevel(level, klass.activity.size) : LEVELS[level]);
/** 끝낸 단계의 점수 [왼쪽, 오른쪽]. 혼자 할 때는 오른쪽이 0 */
let rounds: Round[] = [];
let primary: (() => void) | null = null, countTimer = 0, turn = 0;
let frames = { t: 0, n: 0, fps: 0 };
/** 화면이 끊기면 그림 품질을 낮추고, 다음에도 그 품질로 시작합니다. */
const quality = new Quality(Number(store.get('sky-run-look', '0')));
/** 카메라 연결이 끊기면 달리기를 멈추고 다시 연결하게 합니다. */
const lost = new LostCam({
  ended: () => cam.ended, stuck: () => cam.stuck, lost: () => { pause(); voice.hush(); cam.stop(); players.forEach((p) => p.eye.reset()); }, look: 'panel', quit: () => leave(),
  open: () => { const id = store.get('camera', ''); return cam.open(id || undefined, testVideo, duo()).catch((e) => { if (id) return cam.open(undefined, testVideo, duo()); throw e; }); },
});
const nextPose = poseDeck();
/** 같은 주소(github.io)의 다른 앱과 섞이지 않도록 고유한 이름으로 저장합니다. */
const KEY = 'sky-run-records';
/** 이름별 기록. 이름을 고르지 않았으면 예전부터 쓰던 자리(KEY, best)에 쌓습니다. */
const PEOPLE = 'sky-run-people', people = folk.parsePeople(store.get(PEOPLE, ''));
const savePeople = () => keep(PEOPLE, people, '이름별 기록을');
const guest = () => ({ best: Number(store.get('best', '0')) || 0, records: parseRecords(store.get(KEY, '')) });
const myRecords = () => folk.current(people)?.records ?? guest().records;
const bestOf = () => folk.current(people)?.best ?? guest().best;
function setBest(n: number) { const p = folk.current(people); if (p) { p.best = n; savePeople(); } else if (n) store.set('best', String(n)); else disk.removeItem('best'); }
/** 처음 배우기를 마쳤거나 건너뛴 사람인지. 이름마다 따로 기억합니다. */
const learned = () => { const p = folk.current(people); return p ? !!p.learned : store.get('learned', '0') === '1'; };
function setLearned() { const p = folk.current(people); if (p) { p.learned = true; savePeople(); } else store.set('learned', '1'); }
let records = myRecords();
const saveRecords = () => { const p = folk.current(people); if (p) { p.records = records; savePeople(); return; } keep(KEY, records, '기록을'); };
const today = () => new Date().toLocaleDateString('sv-SE'); // 2027-01-01 모양

// ---------- 화면 ----------
function screen(html: string, center = true, onPrimary: (() => void) | null = null) {
  const s = $('#screen'); s.className = center ? 'center' : ''; s.innerHTML = html; s.scrollTop = 0;
  primary = onPrimary; players.forEach((p) => { p.gestureHold = 0; p.gestureArmed = false; });
  s.querySelector('[data-go]')?.addEventListener('click', () => onPrimary?.());
  s.querySelectorAll<HTMLElement>('[data-say]').forEach((b) => (b.onclick = () => { voice.hush(); voice.say(b.dataset.say!); }));
}
function seg<Tv extends string>(name: string, label: string, options: [Tv, string][], value: Tv, set: (v: Tv) => void) {
  setTimeout(() => document.querySelectorAll<HTMLButtonElement>(`[data-seg=${name}] button`).forEach((b) => (b.onclick = () => {
    set(b.value as Tv); document.querySelectorAll(`[data-seg=${name}] button`).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  })));
  return `<div class="opt"><span>${label}</span><div class="seg" data-seg="${name}">${options.map(([v, t]) => `<button value="${v}" aria-pressed="${v === value}">${t}</button>`).join('')}</div></div>`;
}
const VIEWS: [ViewMode, string][] = [['avatar', '3D 캐릭터'], ['me', '내 모습 합성'], ['fps', '1인칭 시점']];
async function setView(v: ViewMode) { view = v; store.set('view', v); await syncMasks(); tools(); }
async function syncMasks() { for (const p of players) await p.eye.setMasks(view === 'me' || hideRoom); }

/** 선수 수를 정하고 화면을 나눕니다. */
function seat(n: 1 | 2) {
  if (n === 2) second ??= new Player(1, cam, renderer, kit);
  players = n === 2 ? [players[0], second!] : [players[0]];
  players[0].eye.part = n === 2 ? 'left' : 'full'; if (second) { second.eye.part = 'right'; second.eye.other = players[0].eye; } players[0].eye.other = n === 2 ? second!.eye : null;
  players.forEach((p) => { p.eye.reset(); p.style = styleOf(p.id); });
  document.body.classList.toggle('duo', n === 2); $('#sides').replaceChildren(...players.map((p) => p.el));
  layout();
}
function layout() {
  renderer.setPixelRatio(Math.min(devicePixelRatio, LOOKS[quality.level].ratio)); renderer.setSize(innerWidth, innerHeight, false); const w = innerWidth / players.length;
  players.forEach((p, i) => { p.world.layout(i * w, w, innerHeight); p.world.setShadow(LOOKS[quality.level].shadow); });
}
function scenery(theme: number) { dist = 0; players.forEach((p) => { p.world.setTheme(theme); p.world.setCourse([]); }); }

function title() {
  mode = 'title'; learn = false; lessonAt = null; coach = null; after = null; drill = null; quiz = null; pack = null; klass = null; who = null; team = false; if (location.hash) history.replaceState(null, '', location.pathname + location.search); set = false; seat(1); players[0].style = styleOf(0); scenery(0); hudOn(false); audio.stopMusic();
  const best = bestOf(), me = folk.current(people);
  screen(`<section class="title"><h1>하늘길 달리기</h1>
    <p class="lead">웹캠 앞에서 뛰고, 앉고, 피하세요. 화면 속 캐릭터가 내 동작을 그대로 따라 합니다.</p>
    <div class="row"><button class="btn main" data-go>혼자 하기</button><button class="btn main" id="duo">둘이 대결</button><button class="btn main" id="team">둘이 협동</button><button class="btn main" id="quiz">퀴즈 달리기</button><button class="btn" id="learn">처음 배우기</button><button class="btn" id="klass">수업용 모드</button><button class="btn" id="drills">동작 연습하기</button><button class="btn" id="records">기록과 배지</button><button class="btn" id="person">${me ? `하는 사람: ${esc(me.name)}` : '이름 고르기'}</button></div>
    <div class="opts">${seg('from', '시작 단계', LEVELS.map((_, i) => [String(i), `${i + 1}단계${records.stages[i].stars ? `<small>${starLine(records.stages[i].stars)}</small>` : ''}`] as [string, string]), String(from), (v) => { from = Number(v); })}
    ${seg<Style>('style', '움직임 방식', STYLE_IDS.map((s) => [s, STYLES[s].label] as [Style, string]), styleOf(0), (v) => { setStyle(0, v); players[0].style = v; })}
    ${seg('view', '내 모습을 보여 주는 방식', VIEWS, view, (v) => void setView(v))}
    ${seg<Pace>('pace', '빠르기', [['easy', '천천히'], ['normal', '보통'], ['fast', '빠르게']], pace, (v) => { pace = v; store.set('pace', v); })}
    ${seg('auto', '실력에 맞춰 조절 (혼자)', [['1', '켜기'], ['0', '끄기']], auto ? '1' : '0', (v) => { auto = v === '1'; store.set('auto', v); })}</div>
    ${best ? `<p class="lead" style="margin:8px 0 0;font-size:19px">혼자 하기 최고 점수 ${best.toLocaleString()}점</p>` : ''}<p class="hub"><a href="https://wbmaker2.github.io/3d-webcam-game-hub/">다른 웹캠 게임 보기</a> ${offlineNote()}</p></section>`, false, () => void setup(1));
  $('#duo').onclick = () => void setup(2); $('#team').onclick = () => { team = true; void setup(2); }; $('#person').onclick = pickPerson; $('#quiz').onclick = pickQuiz; $('#klass').onclick = openClass; $('#drills').onclick = pick; $('#learn').onclick = () => { learn = true; void setup(1); }; $('#records').onclick = showRecords;
}

// ---------- 수업용 모드 ----------
const saveClass = () => !klass || keep(CLASS, klass, '명단을');
const member = ([g, m]: Turn) => klass!.groups[g].members[m];
const whoName = (t: Turn) => `${klass!.groups[t[0]].name} ${member(t).name}`;
const board = (list: Standing[]) => { const avg = uneven(list); return `<table class="rounds"><tr><th>모둠</th><th>등수</th><th>모둠 점수</th>${avg ? '<th>한 사람 평균</th>' : ''}<th>뛴 사람</th></tr>${list.map((s) => `<tr><th>${esc(s.name)}</th><td>${s.runs ? `${s.rank}등` : ''}</td><td>${s.sum.toLocaleString()}</td>${avg ? `<td>${s.avg.toLocaleString()}</td>` : ''}<td>${s.runs}/${klass!.groups[s.at].members.length}명</td></tr>`).join('')}</table>${avg && !nextTurn(klass!) ? '<p class="hint">모둠마다 뛴 사람 수가 달라서 한 사람 평균으로 등수를 매겼어요.</p>' : ''}`; };

function openClass() { klass = parseClass(store.get(CLASS, '')); if (klass) classHome(); else editClass(); }
/** 순위판: 여기서 차례를 부르고, 활동을 고르고, 준비운동과 정리운동을 합니다. */
function classHome() {
  const k = klass!, next = nextTurn(k), on = started(k), a = k.activity, now = a.pack ? 'pack' : a.subject ?? String(a.stage);
  mode = 'pick'; who = null; quiz = null; pack = null; set = false; cam.stop(); hudOn(false); audio.stopMusic(); scenery(0);
  const opt = (v: string, t: string) => `<option value="${v}" ${v === now ? 'selected' : ''}>${esc(t)}</option>`;
  screen(`<section class="panel klass"><h2>수업용 모드</h2>
    <div class="row" style="margin-bottom:18px">${next ? `<button class="btn main" id="go">다음 차례: ${esc(whoName(next))}</button>` : '<button class="btn main" id="final">모둠 순위 보기</button>'}<button class="btn" id="warm">준비운동</button><button class="btn" id="cool">정리운동</button></div>
    ${on ? board(standings(k)) : `<div class="opts"><label class="opt"><span>무엇을 할까요?</span><select id="act"><optgroup label="장애물 달리기 (마지막에 대장 로봇)">${LEVELS.map((l, i) => opt(String(i), `${i + 1}단계 ${l.name}`)).join('')}</optgroup><optgroup label="퀴즈">${SUBJECT_IDS.map((s) => opt(s, SUBJECTS[s].label)).join('')}</optgroup>${packs.length || a.pack ? `<optgroup label="내가 만든 문제">${a.pack ? opt('pack', a.pack.title) : ''}${packs.map((p, i) => (a.pack && encodePack(p) === encodePack(a.pack) ? '' : opt(`p${i}`, p.title))).join('')}</optgroup>` : ''}</select></label>
      ${seg<Size>('size', '한 사람이 뛰는 시간', [['short', SIZE.short.label], ['normal', SIZE.normal.label]], a.size, (v) => { a.size = v; saveClass(); })}</div>`}
    <div class="groups">${k.groups.map((g, i) => `<div><strong>${esc(g.name)}</strong><div>${g.members.map((m, j) => `<button data-turn="${i},${j}" class="${m.score !== null ? 'done' : m.skip ? 'skip' : ''}" ${m.score !== null ? 'disabled' : ''}>${esc(m.name)}${m.score !== null ? `<small>${m.score.toLocaleString()}점</small>` : m.skip ? '<small>건너뜀</small>' : ''}</button>`).join('')}</div></div>`).join('')}</div>
    <p class="hint">이름을 누르면 그 사람이 먼저 뜁니다.</p>
    <div class="row small" style="margin-top:16px"><button class="btn" id="edit">명단 고치기</button>${on ? '<button class="btn" id="reset">점수만 지우고 새로 시작</button>' : ''}<button class="btn" id="wipe">명단 지우기</button><button class="btn" id="home">처음으로</button></div>
    <p class="hint">이름과 점수는 이 브라우저에만 저장되고 밖으로 보내지 않습니다. 여럿이 쓰는 컴퓨터라면 수업이 끝난 뒤 명단을 지워 주세요.</p></section>`);
  const act = document.querySelector<HTMLSelectElement>('#act'); if (act) act.onchange = () => { const v = act.value; if (v === 'pack') return; a.pack = v[0] === 'p' ? packs[Number(v.slice(1))] : null; a.subject = SUBJECT_IDS.find((s) => s === v) ?? null; a.stage = /^\d$/.test(v) ? Number(v) : 0; saveClass(); classHome(); };
  document.querySelectorAll<HTMLButtonElement>('[data-turn]').forEach((b) => (b.onclick = () => startTurn(b.dataset.turn!.split(',').map(Number) as Turn)));
  if (next) $('#go').onclick = () => startTurn(next); else $('#final').onclick = classFinal;
  $('#warm').onclick = () => stretch('warm'); $('#cool').onclick = () => stretch('cool'); $('#edit').onclick = editClass; $('#home').onclick = title;
  const sure = (id: string, ask: string, f: () => void) => { const b = document.querySelector<HTMLButtonElement>(id); if (b) b.onclick = () => { if (b.dataset.sure) return f(); b.dataset.sure = '1'; b.textContent = ask; }; };
  sure('#reset', '정말 점수를 지울까요?', () => { restart(k); saveClass(); classHome(); }); sure('#wipe', '정말 이름과 점수를 모두 지울까요?', () => { disk.removeItem(CLASS); title(); });
}
function editClass() {
  mode = 'pick'; const old = klass?.groups ?? [], first = old.length ? old.map((g) => ({ name: g.name, members: g.members.map((m) => m.name) })) : Array.from({ length: 4 }, (_, i) => ({ name: `${i + 1}모둠`, members: [] as string[] }));
  const card = (g: { name: string; members: string[] }) => `<div class="gcard"><div><input data-f="name" maxlength="${MAX.name}" value="${esc(g.name)}" aria-label="모둠 이름" /><button type="button" aria-label="이 모둠 지우기">×</button></div><textarea data-f="members" rows="5" aria-label="모둠원 이름" placeholder="한 줄에 한 명씩">${esc(g.members.join('\n'))}</textarea></div>`;
  screen(`<section class="panel editor klass"><h2>모둠 명단</h2><p>모둠원 이름을 한 줄에 한 명씩 적어 주세요. 이름 대신 번호나 별명을 써도 됩니다.</p>
    <details><summary>전체 명단을 붙여 넣고 모둠으로 나누기</summary><textarea id="bulk" rows="4" aria-label="전체 명단" placeholder="가람, 나래, 다온"></textarea><div class="row"><label>모둠 수 <select id="many">${[1, 2, 3, 4, 5, 6].map((n) => `<option ${n === 4 ? 'selected' : ''}>${n}</option>`).join('')}</select></label><button class="btn" id="putin">차례대로 나누기</button></div></details>
    <div class="gcards" id="rows">${first.map(card).join('')}</div><div class="row"><button class="btn" id="more">모둠 더하기</button></div>
    <p class="err" id="perr" role="alert" hidden></p>
    <div class="row" style="margin-top:20px"><button class="btn main" id="save">저장하기</button><button class="btn" id="cancel">취소</button></div>
    <p class="hint">모둠은 ${MAX.groups}개, 한 모둠은 ${MAX.members}명까지 넣을 수 있어요. 이름은 이 브라우저에만 저장되고 밖으로 보내지 않습니다.</p></section>`);
  const rows = $('#rows'), err = (m: string) => { const e = $('#perr'); e.textContent = m; e.hidden = !m; };
  rows.onclick = (e) => { (e.target as HTMLElement).closest('button')?.closest('.gcard')!.remove(); };
  $('#more').onclick = () => { if (rows.children.length >= MAX.groups) return err(`모둠은 ${MAX.groups}개까지 만들 수 있어요.`); rows.insertAdjacentHTML('beforeend', card({ name: `${rows.children.length + 1}모둠`, members: [] })); };
  $('#putin').onclick = () => { const names = parseNames($<HTMLTextAreaElement>('#bulk').value); if (!names.length) return err('붙여 넣은 이름이 없어요.'); rows.innerHTML = deal(names, Number($<HTMLSelectElement>('#many').value)).map((members, i) => card({ name: `${i + 1}모둠`, members })).join(''); err(''); };
  $('#cancel').onclick = () => (klass ? classHome() : title());
  $('#save').onclick = () => {
    const input = [...rows.children].map((c) => ({ name: c.querySelector('input')!.value, members: parseNames(c.querySelector('textarea')!.value) })), { groups, problem } = makeGroups(input, old); if (problem) return err(problem);
    const before = klass; klass = before ? { ...before, groups } : newClass(groups);
    if (!saveClass()) { klass = before; return err('이 브라우저에 저장하지 못했어요. 시크릿 창이라면 일반 창에서 다시 해 주세요.'); }
    classHome();
  };
}
function startTurn(t: Turn) { const a = klass!.activity; who = t; drill = null; pack = a.pack; quiz = a.pack ? 'mine' : a.subject; level = a.stage; void setup(1); }
function skipTurn() { const t = who!; member(t).skip = true; saveClass(); const n = nextTurn(klass!); if (n) startTurn(n); else classHome(); }
function classResult() {
  const k = klass!, t = who!, p = players[0], y = p.tally, all = p.obstacles.length, n = y.perfect + y.good, s = p.moved; finish(k, t, y.score, s); const saved = saveClass(), next = nextTurn(k);
  for (let i = 0; i < 3; i++) p.celebrate();
  screen(`<section class="panel klass"><h2>${esc(member(t).name)}, 잘 달렸어요!</h2>
    <div class="stats"><div>점수<strong>${y.score.toLocaleString()}</strong></div><div>${quiz ? '맞힌 문제' : '성공'}<strong>${n}/${all}</strong></div><div>최고 콤보<strong>${y.best}</strong></div>${quiz ? '' : `${moved(p)[0]}`}${moved(p)[2]}</div>${advice(p)}
    ${quiz ? review(p.obstacles.filter((o) => o.verdict === 'miss')) : ''}${board(standings(k))}${saved ? '' : '<p class="err">점수를 이 브라우저에 저장하지 못했어요. 창을 닫으면 점수가 사라져요.</p>'}
    <div class="row"><button class="btn main" data-go>${next ? `다음 차례: ${esc(whoName(next))}` : '모둠 순위 보기'}</button><button class="btn" id="again">다시 뛰기</button><button class="btn" id="home">순위판</button></div><p class="hint">양손을 번쩍 들어도 넘어갑니다.</p></section>`, true, () => (next ? startTurn(next) : classFinal()));
  $('#again').onclick = () => { member(t).score = null; saveClass(); startTurn(t); }; $('#home').onclick = classHome;
}
function classFinal() {
  const k = klass!, list = standings(k), top = list.filter((s) => s.rank === 1 && s.runs); mode = 'pick'; set = false; who = null; quiz = null; pack = null; cam.stop(); hudOn(false); scenery(0); audio.unlock(); audio.sfx.clear(); for (let i = 0; i < 4; i++) players[0].celebrate();
  screen(`<section class="panel klass"><h2>${!top.length ? '아직 뛴 사람이 없어요' : top.length > 1 ? `공동 1등 ${top.map((s) => esc(s.name)).join(', ')}!` : `${esc(top[0].name)} 1등!`}</h2>${board(list)}
    <h3>우리가 함께 움직인 횟수</h3><div class="stats">${MOVES.map(([key, label, unit]) => `<div>${label}<strong>${k.moves[key].toLocaleString()}${unit}</strong></div>`).join('')}</div>
    <div class="row"><button class="btn main" id="cool">정리운동 하기</button><button class="btn" id="home">순위판</button></div></section>`);
  $('#cool').onclick = () => stretch('cool'); $('#home').onclick = classHome;
}

/** 카메라 없이 모두 제자리에서 따라 하는 준비운동과 정리운동. 그림 두 장을 번갈아 보여 줍니다. */
interface Stretch { label: string; tip: string; a: string; b: string; sec: number; /** 그림이 바뀌는 간격(초) */ beat: number }
const man = (p: PoseName, flip = false) => icon('pose', undefined, p, flip), mirror = (svg: string) => `<span class="flip">${svg}</span>`;
const STRETCH: Record<'warm' | 'cool', Stretch[]> = {
  warm: [
    { label: '제자리 걷기', tip: '무릎을 가볍게 들며 걸어요', a: icon('run'), b: mirror(icon('run')), sec: 15, beat: 0.6 },
    { label: '팔 벌려 위로 쭉', tip: '팔을 옆으로 벌렸다가 머리 위로 올려요', a: man('T'), b: man('Y'), sec: 12, beat: 1.5 },
    { label: '옆구리 늘리기', tip: '한 팔을 높이 들고 반대쪽으로 천천히 기울여요', a: man('ONEUP'), b: man('ONEUP', true), sec: 16, beat: 4 },
    { label: '무릎 굽혔다 펴기', tip: '허리에 손을 얹고 천천히 앉았다가 일어나요', a: man('HIPS'), b: icon('duck'), sec: 14, beat: 1.75 },
    { label: '가볍게 점프', tip: '무릎을 살짝 굽히며 사뿐히 내려와요', a: man('PENGUIN'), b: icon('jump'), sec: 10, beat: 0.6 },
  ],
  cool: [
    { label: '천천히 걷기', tip: '숨이 편안해질 때까지 제자리에서 걸어요', a: icon('run'), b: mirror(icon('run')), sec: 15, beat: 1 },
    { label: '깊게 숨쉬기', tip: '팔을 올리며 들이마시고, 내리며 길게 내쉬어요', a: man('PENGUIN'), b: man('CIRCLE'), sec: 20, beat: 4 },
    { label: '옆구리 늘리기', tip: '한 팔을 높이 들고 반대쪽으로 천천히 기울여요', a: man('ONEUP'), b: man('ONEUP', true), sec: 16, beat: 4 },
    { label: '다리 늘리기', tip: '다리를 넓게 벌리고 한쪽 무릎씩 천천히 굽혀요', a: man('HERO'), b: man('HERO', true), sec: 16, beat: 4 },
    { label: '팔다리 털기', tip: '힘을 빼고 가볍게 털어요', a: man('PENGUIN'), b: man('SCARECROW'), sec: 10, beat: 0.5 },
  ],
};
function stretch(kind: 'warm' | 'cool') {
  const list = STRETCH[kind], name = kind === 'warm' ? '준비운동' : '정리운동'; let i = 0, left = list[0].sec, hold = false, was = performance.now();
  mode = 'pick'; audio.unlock(); if (kind === 'warm') audio.startMusic(0); else audio.stopMusic();
  const show = () => {
    const s = list[i]; screen(`<section class="panel stretch"><p>${name} ${i + 1}/${list.length}</p><h2>${s.label}</h2><p>${s.tip}.</p><div class="figure"><div>${s.a}</div><div hidden>${s.b}</div><strong id="left"></strong></div>
      <div class="row"><button class="btn main" id="hold">${hold ? '이어서 하기' : '잠깐 멈춤'}</button><button class="btn" id="skip">${i + 1 < list.length ? '다음 동작' : '끝내기'}</button><button class="btn" id="home">순위판</button></div><p class="hint">${i + 1 < list.length ? `다음은 ${list[i + 1].label}입니다. ` : ''}옆 사람과 부딪치지 않게 해요. 앉아서 하는 친구는 팔과 상체만 따라 해요. 카메라는 쓰지 않습니다.</p></section>`);
    $('#hold').onclick = () => { hold = !hold; $('#hold').textContent = hold ? '이어서 하기' : '잠깐 멈춤'; }; $('#skip').onclick = go; $('#home').onclick = end;
  };
  const end = () => { clearInterval(timer); classHome(); }, go = () => { if (++i >= list.length) return end(); left = list[i].sec; hold = false; audio.sfx.good(); show(); };
  const tick = () => {
    const now = performance.now(), dt = Math.min(0.5, (now - was) / 1000); was = now; if (!document.querySelector('.stretch')) return clearInterval(timer); if (hold) return;
    left -= dt; if (left <= 0) return go();
    const s = list[i], odd = Math.floor((s.sec - left) / s.beat) % 2 === 1, f = document.querySelectorAll<HTMLElement>('.figure > div'); f[0].hidden = odd; f[1].hidden = !odd; $('#left').textContent = String(Math.ceil(left));
  };
  const timer = window.setInterval(tick, 100); show(); tick();
}

// ---------- 기록과 배지 ----------
const starLine = (n: number) => `<span class="sl" role="img" aria-label="별 ${n}개"><b>${'★'.repeat(n)}</b>${'★'.repeat(3 - n)}</span>`;
const starLine3 = (r: typeof records) => `별 ${r.stages.reduce((n, s) => n + s.stars, 0)}개, 배지 ${BADGE_IDS.filter((b) => r.badges[b]).length}개`;
const medal = (b: Badge) => {
  const art: Record<Badge, string> = { first: icon('run'), star3: '<em>★</em>', clean: '<em>0</em>', combo10: '<em>10</em>', combo20: '<em>20</em>', all: '<em>5</em>', allStars: '<em>15★</em>', jump100: icon('jump'), squat100: icon('duck'), step1000: '<em>1000</em>', drills: icon('pose'), duo: '<em>2인</em>', team: '<em>협동</em>', quiz10: '<em>만점</em>', quiz100: '<em>?</em>', boss1: icon('punch'), boss10: '<em>10대장</em>' };
  return `<span class="medal" aria-hidden="true">${art[b]}</span>`;
};
/** 결과 화면에 붙이는 새 배지 알림 */
const freshBadges = (got: Badge[]) => (got.length ? `<div class="fresh"><strong>새 배지를 받았어요!</strong>${got.map((b) => `<div>${medal(b)}${BADGES[b].label}</div>`).join('')}</div>` : '');
function showRecords() {
  mode = 'pick'; const n = BADGE_IDS.filter((b) => records.badges[b]).length, best = bestOf(), me = folk.current(people);
  screen(`<section class="panel records"><h2>${me ? `${esc(me.name)}의 기록과 배지` : '기록과 배지'}</h2>
    <table class="rounds"><tr><th>단계</th><th>별</th><th>최고 점수</th></tr>${LEVELS.map((l, i) => { const s = records.stages[i]; return `<tr><th>${i + 1}단계 ${l.name}</th><td>${starLine(s.stars)}</td><td>${s.score ? s.score.toLocaleString() : '아직 없음'}</td></tr>`; }).join('')}${best ? `<tr><th>한 번에 모은 최고 점수</th><td></td><td>${best.toLocaleString()}</td></tr>` : ''}</table>
    <h3>지금까지 움직인 횟수</h3><div class="stats">${MOVES.map(([k, label, unit]) => `<div>${label}<strong>${records.moves[k].toLocaleString()}${unit}</strong></div>`).join('')}</div>
    <h3>퀴즈 달리기</h3><div class="stats">${SUBJECT_IDS.map((s) => `<div>${SUBJECTS[s].label}<strong>${records.quiz.best[s]}/${QUIZ_COUNT}</strong></div>`).join('')}<div>모두 맞힌 문제<strong>${records.quiz.right.toLocaleString()}개</strong></div></div>
    <h3>배지 ${BADGE_IDS.length}개 중 ${n}개</h3><div class="badges">${BADGE_IDS.map((b) => `<div class="${records.badges[b] ? 'got' : ''}">${medal(b)}<strong>${BADGES[b].label}</strong><small>${BADGES[b].how}</small><small>${records.badges[b] ? `${records.badges[b]!.replaceAll('-', '. ')}. 받음` : '아직 못 받음'}</small></div>`).join('')}</div>
    <div class="row"><button class="btn main" id="home">처음으로</button><button class="btn" id="person">다른 이름 보기</button><button class="btn" id="wipe">${me ? '이 이름의 기록 지우기' : '기록 지우기'}</button></div>
    <p class="hint">기록은 이 브라우저에만 저장됩니다. 점프 없이 하거나 의자에 앉아서 하면 만세를 점프로, 숙이기를 앉기로, 팔 흔들기를 발걸음으로 셉니다. 별과 점수는 혼자 할 때, 움직인 횟수와 퀴즈는 둘이 할 때를 빼고 쌓입니다. 둘이 대결과 협동의 배지는 첫 화면에서 고른 이름이 받습니다.</p></section>`);
  $('#home').onclick = title; $('#person').onclick = pickPerson;
  $('#wipe').onclick = (e) => { const b = e.currentTarget as HTMLButtonElement; if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = '정말 지울까요? 되돌릴 수 없어요'; return; } records = emptyRecords(); saveRecords(); setBest(0); showRecords(); };
}

/** 누가 하는지 고르기. 이름마다 기록이 따로 쌓입니다. */
function pickPerson() {
  mode = 'pick'; const g = guest(), some = folk.hasRecords(g.records, g.best); let fixing = '';
  const sum = (r: typeof records, best: number) => `<span>${starLine3(r)}${best ? `, 최고 ${best.toLocaleString()}점` : ''}</span>`, now = (on: boolean) => `<button class="btn main" data-do="use">${on ? '이어서 하기' : '고르기'}</button>`;
  screen(`<section class="panel editor people"><h2>누가 하나요?</h2><p>고른 이름으로 혼자 하기의 점수와 배지가 따로 쌓여요.</p>
    <ul class="packs">${people.list.map((p, i) => `<li data-at="${i}" class="${p.name === people.now ? 'now' : ''}"><strong>${esc(p.name)}</strong>${sum(p.records, p.best)}${now(p.name === people.now)}<button class="btn" data-do="fix">고치기</button><button class="btn" data-do="del">지우기</button></li>`).join('')}
    <li data-at="-1" class="${people.now ? '' : 'now'}"><strong>이름 없이</strong>${sum(g.records, g.best)}${now(!people.now)}</li></ul>
    <form id="add" style="margin-top:22px"><label class="opt"><span id="ask">새 이름 (${folk.PEOPLE.name}자까지)</span><input id="pname" maxlength="${folk.PEOPLE.name * 2}" autocomplete="off" /></label>
    ${some ? '<label class="keep" id="keep"><input type="checkbox" id="carry" /> “이름 없이” 쌓인 기록을 이 이름으로 옮기기</label>' : ''}
    <p class="err" id="perr" role="alert" hidden></p><div class="row" style="margin-top:14px"><button class="btn main" id="save">이름 넣기</button><button type="button" class="btn" id="home">처음으로</button></div></form>
    <p class="hint">이름과 기록은 이 브라우저에만 저장되고 밖으로 보내지 않습니다. 별명을 써도 돼요. 수업용 모드의 명단과는 따로입니다.</p></section>`);
  const err = (m: string) => { const e = $('#perr'); e.textContent = m; e.hidden = !m; }, field = $<HTMLInputElement>('#pname');
  const use = () => { records = myRecords(); title(); }, lost = '이 브라우저에 저장하지 못했어요. 시크릿 창이라면 일반 창에서 다시 해 주세요.';
  $('#home').onclick = title;
  document.querySelectorAll<HTMLElement>('[data-at]').forEach((li) => li.querySelectorAll<HTMLButtonElement>('[data-do]').forEach((b) => (b.onclick = () => {
    const p = people.list[Number(li.dataset.at)] as folk.Person | undefined;
    if (b.dataset.do === 'use') { people.now = p?.name ?? ''; savePeople(); use(); }
    else if (b.dataset.do === 'fix') { fixing = p!.name; field.value = fixing; $('#ask').textContent = '고칠 이름'; $('#save').textContent = '이름 바꾸기'; if (some) $('#keep').hidden = true; err(''); field.focus(); field.select(); }
    else if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = '기록까지 지울까요?'; }
    else { folk.remove(people, p!.name); savePeople(); records = myRecords(); pickPerson(); }
  })));
  $<HTMLFormElement>('#add').onsubmit = (e) => {
    e.preventDefault(); const { name, problem } = folk.checkName(people, field.value, fixing); if (problem) return err(problem);
    if (fixing) { const old = fixing; folk.rename(people, old, name); if (!savePeople()) { folk.rename(people, name, old); return err(lost); } return pickPerson(); }
    const carry = some && $<HTMLInputElement>('#carry').checked, was = people.now; folk.add(people, name, carry ? g : undefined);
    if (!savePeople()) { folk.remove(people, name); people.now = was; return err(lost); }
    if (carry) { disk.removeItem(KEY); disk.removeItem('best'); } // 새 이름으로 저장된 것을 확인한 뒤에만 옛 자리를 비웁니다.
    use();
  };
}

// ---------- 퀴즈 달리기 ----------
const seats = () => seg('seats', '몇 명이 하나요?', [['1', '혼자'], ['2', '둘이 대결'], ['team', '둘이 협동']], quizWay, (v) => { quizWay = v; });
function pickQuiz() {
  mode = 'pick'; quiz = null; team = false; hudOn(false); audio.stopMusic(); scenery(0);
  screen(`<section class="panel"><h2>어떤 퀴즈를 풀까요?</h2><p>문제가 나오면 정답이 적힌 문 쪽으로 한 걸음 옮기세요.</p>
    ${seats()}
    ${voice.ready() ? seg('say', '영어 낱말 읽어 주기', [['1', '켜기'], ['0', '끄기']], voice.enabled() ? '1' : '0', (v) => voice.setEnabled(v === '1')) : '<p class="hint">이 컴퓨터에는 영어 음성이 없어서 낱말을 읽어 드리지 못해요.</p>'}
    <div class="moves picks">${SUBJECT_IDS.map((s) => `<button class="move" data-quiz="${s}"><em>${SUBJECTS[s].art}</em>${SUBJECTS[s].label}</button>`).join('')}</div>
    <h3>내가 만든 문제</h3>${packs.length ? `<ul class="packs">${packs.map((p, i) => `<li data-pack="${i}"><strong>${esc(p.title)}</strong><span>${p.items.length}문제</span><button class="btn main" data-do="play">하기</button><button class="btn" data-do="link">링크 나누기</button><button class="btn" data-do="edit">고치기</button><button class="btn" data-do="del">지우기</button></li>`).join('')}</ul>` : '<p>어떤 과목이든 문제와 답을 직접 넣어 퀴즈로 만들 수 있어요.</p>'}
    <div class="row" style="margin-top:18px"><button class="btn" id="make">문제 만들기</button><button class="btn" id="home">처음으로</button></div></section>`);
  document.querySelectorAll<HTMLButtonElement>('[data-quiz]').forEach((b) => (b.onclick = () => { quiz = b.dataset.quiz as Subject; startQuiz(); }));
  $('#make').onclick = () => editPack(null);
  document.querySelectorAll<HTMLElement>('[data-pack]').forEach((li) => li.querySelectorAll<HTMLButtonElement>('[data-do]').forEach((b) => (b.onclick = () => {
    const i = Number(li.dataset.pack), p = packs[i];
    if (b.dataset.do === 'play') playPack(p); else if (b.dataset.do === 'edit') editPack(i); else if (b.dataset.do === 'link') void shareLink(p, li);
    else if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = '정말 지울까요?'; } else { packs.splice(i, 1); savePacks(); pickQuiz(); }
  })));
  $('#home').onclick = () => { cam.stop(); title(); };
}
function startQuiz() { const n = quizWay === '1' ? 1 : 2; team = quizWay === 'team'; if (set && players.length === n) quizIntro(); else void setup(n); }
function playPack(p: Pack) { quiz = 'mine'; pack = p; startQuiz(); }
function savePacks() { return keep(PACKS, packs, '문제를'); }

/** 링크를 복사하고, 복사가 막힌 브라우저에서도 쓸 수 있게 주소를 함께 보여 줍니다. */
async function shareLink(p: Pack, at: HTMLElement) {
  const url = `${location.origin}${location.pathname}#q=${encodePack(p)}`, ok = await navigator.clipboard.writeText(url).then(() => true, () => false);
  document.querySelector('.link')?.remove(); const box = document.createElement('div'), field = document.createElement('input'), note = document.createElement('p'); box.className = 'link';
  note.textContent = `${ok ? '링크를 복사했어요. 메신저나 게시판에 붙여 넣으세요.' : '아래 주소를 복사해서 나눠 주세요.'} 링크를 받은 사람은 누구나 문제와 정답을 볼 수 있어요.`;
  field.readOnly = true; field.value = url; field.setAttribute('aria-label', '나눌 주소'); field.onfocus = () => field.select(); box.append(note, field); at.append(box); if (!ok) field.focus();
}

/** 문제 만들기와 고치기. at 은 고칠 묶음의 자리(새로 만들면 null) */
function editPack(at: number | null) {
  mode = 'pick'; cam.stop(); set = false; // 글을 쓰는 동안에는 카메라를 끕니다.
  const now = at === null ? null : packs[at], row = (i: Item) => `<li><input data-f="q" maxlength="${LIMIT.q}" value="${esc(i.q)}" aria-label="문제" /><input data-f="a" maxlength="${LIMIT.a}" value="${esc(i.a)}" aria-label="정답" /><input data-f="x" maxlength="${LIMIT.a}" value="${esc(i.x)}" aria-label="오답" /><button type="button" aria-label="이 줄 지우기">×</button></li>`;
  const blank = { q: '', a: '', x: '' }, first = now ? now.items : Array.from({ length: 5 }, () => blank);
  screen(`<section class="panel editor"><h2>${now ? '문제 고치기' : '문제 만들기'}</h2>
    <label class="opt"><span>제목</span><input id="ptitle" maxlength="${LIMIT.title}" value="${now ? esc(now.title) : ''}" placeholder="예: 사회 3단원" /></label>
    <div class="heads"><span>문제 (${LIMIT.q}자까지)</span><span>정답 (${LIMIT.a}자까지)</span><span>오답 (비워도 돼요)</span></div><ol id="rows">${first.map(row).join('')}</ol>
    <div class="row"><button class="btn" id="more">한 줄 더</button></div>
    <p class="hint">오답을 비우면 다른 문제의 정답 가운데 하나가 나옵니다. 문제는 ${LIMIT.max}개까지 넣을 수 있어요.</p>
    <details><summary>한꺼번에 붙여 넣기</summary><p>엑셀이나 한글 표에서 문제, 정답, 오답 세 칸을 복사해 붙여 넣으세요. 쉼표로 나눠 한 줄에 한 문제씩 써도 됩니다.</p><textarea id="bulk" rows="5" placeholder="우리나라의 수도는?, 서울, 부산"></textarea><button class="btn" id="putin">위 칸에 넣기</button></details>
    <p class="err" id="perr" role="alert" hidden></p>
    <div class="row" style="margin-top:20px"><button class="btn main" id="save">저장하기</button><button class="btn" id="cancel">취소</button></div>
    <p class="hint">만든 문제는 이 브라우저에만 저장됩니다. 링크로 나눌 수 있으니 이름이나 연락처 같은 개인정보는 넣지 마세요.</p></section>`);
  const rows = $('#rows'), err = (m: string) => { const e = $('#perr'); e.textContent = m; e.hidden = !m; };
  const read = (): Item[] => [...rows.children].map((li) => { const f = (k: string) => li.querySelector<HTMLInputElement>(`[data-f=${k}]`)!.value; return { q: f('q'), a: f('a'), x: f('x') }; });
  const filled = (i: Item) => !!(i.q.trim() || i.a.trim() || i.x.trim()), add = (i: Item) => rows.insertAdjacentHTML('beforeend', row(i));
  rows.onclick = (e) => { const b = (e.target as HTMLElement).closest('button'); if (b) b.parentElement!.remove(); };
  $('#more').onclick = () => { add(blank); rows.lastElementChild!.querySelector('input')!.focus(); };
  $('#putin').onclick = () => { const box = $<HTMLTextAreaElement>('#bulk'), got = parseLines(box.value); if (!got.length) return err('붙여 넣은 글이 없어요.'); const all = [...read().filter(filled), ...got]; rows.innerHTML = ''; all.forEach(add); box.value = ''; err(checkPack({ title: '', items: all }).problem ?? ''); };
  $('#cancel').onclick = pickQuiz;
  $('#save').onclick = () => {
    const { pack: p, problem } = checkPack({ title: $<HTMLInputElement>('#ptitle').value, items: read() }); if (problem) return err(problem);
    if (at === null && packs.length >= LIMIT.packs) return err(`문제 묶음은 ${LIMIT.packs}개까지 저장할 수 있어요. 안 쓰는 것을 지운 뒤 다시 저장해 주세요.`);
    const old = packs; packs = at === null ? [...packs, p] : packs.map((v, i) => (i === at ? p : v));
    if (!savePacks()) { packs = old; return err('이 브라우저에 저장하지 못했어요. 시크릿 창이라면 일반 창에서 다시 해 주세요.'); }
    pickQuiz();
  };
}

/** 링크로 받은 문제. 정답이 미리 보이지 않게 제목과 개수만 보여 줍니다. */
function openLink(): boolean {
  const m = location.hash.match(/^#q=(.+)$/); if (!m) return false;
  const hash = location.hash, p = decodePack(m[1]); title(); mode = 'pick';
  if (!p) { screen('<section class="panel"><h2>문제를 열지 못했어요</h2><p>링크가 잘렸거나 잘못되었어요. 보낸 사람에게 링크 전체를 다시 받아 주세요.</p><div class="row" style="margin-top:22px"><button class="btn main" id="home">처음으로</button></div></section>'); $('#home').onclick = title; return true; }
  history.replaceState(null, '', hash); // 새로 고쳐도 같은 문제가 열리게 둡니다.
  const code = encodePack(p), have = () => packs.some((v) => encodePack(v) === code);
  screen(`<section class="panel"><h2>${esc(p.title)}</h2><p>링크로 받은 퀴즈 ${p.items.length}문제입니다. 문제가 나오면 정답이 적힌 문 쪽으로 한 걸음 옮기세요.</p>
    ${seats()}
    <div class="row" style="margin-top:22px"><button class="btn main" id="go">시작하기</button><button class="btn" id="keep">내 문제로 저장</button><button class="btn" id="home">처음으로</button></div><p class="hint">다른 사람이 만든 문제라 틀린 내용이 있을 수 있어요.</p></section>`);
  const keep = $<HTMLButtonElement>('#keep'), kept = () => { keep.textContent = '저장했어요'; keep.disabled = true; }; if (have()) kept();
  keep.onclick = () => { if (packs.length >= LIMIT.packs) { keep.textContent = '저장할 자리가 없어요'; return; } packs.push(p); if (savePacks()) kept(); else { packs.pop(); keep.textContent = '저장하지 못했어요'; } };
  $('#go').onclick = () => playPack(p); $('#home').onclick = title; return true;
}
function quizIntro() {
  mode = 'intro'; hudOn(false); scenery(stage().theme); tempo = new Tempo();
  screen(`<section class="panel"><h2>${esc(quizName())} 퀴즈</h2><p>정답이 왼쪽에 있으면 왼쪽으로, 오른쪽에 있으면 오른쪽으로 크게 한 걸음 옮기세요. 문을 지나면 가운데로 돌아와요. 제자리에서 뛰면 점수를 더 받아요.</p>${team ? '<p>두 사람이 맞힌 수를 더해 목표를 넘기면 성공이에요. 목표는 화면 위에 나와요.</p>' : ''}${guides()}
    <div class="row" style="margin-top:22px"><button class="btn main" data-go>출발</button><button class="btn" id="other">다른 퀴즈</button></div><p class="hint">${UP()} 잠깐 기다려도 출발합니다.</p></section>`, true, () => play(0));
  $('#other').onclick = pickQuiz;
}
/** 결과 화면의 [점프, 앉기, 발걸음] 횟수. 움직임 방식에 맞는 이름으로 적습니다. */
const moved = (p: Player) => { const s = p.moved, q = p.style; return [`<div>${move(q, 'jump', '점프')}<strong>${s.jumps}회</strong></div>`, `<div>${move(q, 'duck', '앉기')}<strong>${s.squats}회</strong></div>`, `<div>${q === 'chair' ? '팔 흔들기' : '발걸음'}<strong>${s.steps}${q === 'chair' ? '회' : '보'}</strong></div>`]; };
/** 이번 단계에서 가장 많이 나온 놓친 까닭 */
const advice = (p: Player) => { const n = new Map<string, number>(); p.hints.forEach((h) => n.set(h, (n.get(h) ?? 0) + 1)); const top = [...n].sort((a, b) => b[1] - a[1])[0]; return top ? `<p>놓쳤을 때 가장 많이 나온 안내: “${top[0]}” (${top[1]}번)</p>` : ''; };
/** 영어 낱말 옆의 듣기 단추 */
const hear = (q: Obstacle['quiz']) => { const w = voice.before(q!) ?? voice.after(q!); return w && voice.ready() ? `<button data-say="${esc(w)}" aria-label="${esc(w)} 발음 듣기">듣기</button>` : ''; };
const review = (list: Obstacle[]) => (list.length ? `<h3>다시 볼 문제</h3><ul class="review">${list.map((o) => `<li>${esc(o.quiz!.q)} = <b>${esc(solution(o.quiz!))}</b>${hear(o.quiz)}</li>`).join('')}</ul>` : '');
function quizResult() {
  const right = (p: Player) => p.tally.perfect + p.tally.good, p = players[0], all = p.obstacles.length, mine = quiz === 'mine'; let got: Badge[] = [];
  const buttons = `<div class="row"><button class="btn main" ${duo() ? 'id="more"' : 'data-go'}>${mine ? '' : '새 문제로 '}한 번 더</button><button class="btn" id="other">다른 퀴즈</button><button class="btn" id="home">처음으로</button></div>`;
  if (team) {
    const sum = together(), ok = sum >= goal; if (ok) cheer(null);
    screen(`<section class="panel"><h2>${ok ? '목표 달성!' : `아쉬워요, ${goal - sum}문제만 더!`}</h2>${shared(sum, goal, '문제', (i) => right(players[i]))}${review(p.obstacles.filter((_, i) => players.some((q) => q.obstacles[i].verdict === 'miss')))}${buttons}</section>`);
    $('#more').onclick = () => play(0);
  } else if (duo()) {
    const r: Round = [players[0].tally.score, players[1].tally.score], w = winner(r); cheer(w);
    screen(`<section class="panel"><h2>${w === null ? '무승부!' : `${NAMES[w]} 승리!`}</h2>${versus(r, (i) => `${all}문제 중 ${right(players[i])}문제 정답`)}${review(p.obstacles.filter((o, i) => players.some((q) => q.obstacles[i].verdict === 'miss')))}${buttons}</section>`); // 기뻐서 만세를 불러도 넘어가지 않게 단추로만
    $('#more').onclick = () => play(0);
  } else {
    const n = right(p); addMoves(records, p.moved); addQuiz(records, quiz === 'mine' ? null : quiz, p.tally); got = award(records, today()); saveRecords(); if (n === all) for (let k = 0; k < 3; k++) p.celebrate();
    screen(`<section class="panel"><h2>${all}문제 중 ${n}문제 정답${n ? '!' : ''}</h2><div class="stats"><div>점수<strong>${p.tally.score.toLocaleString()}</strong></div><div>최고 콤보<strong>${p.tally.best}</strong></div>${quiz === 'mine' ? '' : `<div>가장 많이 맞힌 수<strong>${records.quiz.best[quiz!]}</strong></div>`}</div>${freshBadges(got)}${review(p.obstacles.filter((o) => o.verdict === 'miss'))}${buttons}<p class="hint">양손을 번쩍 들면 한 번 더 합니다.</p></section>`, true, () => play(0));
  }
  $('#other').onclick = pickQuiz; $('#home').onclick = () => { cam.stop(); title(); };
}

/** 연습할 동작 고르기 */
function pick() {
  mode = 'pick'; drill = null; hudOn(false); audio.stopMusic(); scenery(0); const st = players[0].style;
  const art: Record<Drill, string> = { jump: sign(st, 'jump'), duck: sign(st, 'duck'), side: icon('right'), low: icon('duckR'), pose: icon('pose'), punch: icon('punch'), run: sign(st, 'run'), chain: `<div class="two">${sign(st, 'jump')}${sign(st, 'duck')}</div>`, moving: icon('look'), boss: '<em>대장</em>' };
  screen(`<section class="panel"><h2>어떤 동작을 연습할까요?</h2><p>고른 동작만 천천히 나옵니다. 점수는 최고 기록에 들어가지 않아요.</p>
    <div class="moves picks">${(Object.keys(DRILLS) as Drill[]).filter((d) => st !== 'chair' || d !== 'low').map((d) => `<button class="move" data-drill="${d}">${art[d]}${drillName(st, d, DRILLS[d].label)}</button>`).join('')}</div>
    <div class="row"><button class="btn" id="home">처음으로</button></div></section>`);
  document.querySelectorAll<HTMLButtonElement>('[data-drill]').forEach((b) => (b.onclick = () => { drill = b.dataset.drill as Drill; if (set) drillIntro(); else void setup(1); }));
  $('#home').onclick = () => { cam.stop(); title(); };
}
function drillIntro() {
  mode = 'intro'; hudOn(false); scenery(stage().theme); tempo = new Tempo(); const d = DRILLS[drill!], st = players[0].style;
  screen(`<section class="panel"><h2>${drillName(st, drill!, d.label)} 연습</h2><p>${drillTip(st, drill!, d.tip)}.</p><div class="row" style="margin-top:22px"><button class="btn main" data-go>출발</button><button class="btn" id="other">다른 동작</button></div><p class="hint">양손을 번쩍 들고 잠깐 기다려도 출발합니다.</p></section>`, true, () => play(0));
  $('#other').onclick = pick;
}
function drillResult() {
  const p = players[0]; addMoves(records, p.moved); addDrill(records, drill!, p.tally); if (p.style === 'chair' && drill === 'duck') addDrill(records, 'low', p.tally); /* 앉아서는 나오지 않는 연습 */ const got = award(records, today()); saveRecords();
  const t = p.tally, n = t.perfect + t.good, all = n + t.miss, d = DRILLS[drill!]; if (n === all) for (let k = 0; k < 3; k++) p.celebrate();
  screen(`<section class="panel"><h2>${all}번 중 ${n}번 성공${n ? '!' : ''}</h2><div class="stats"><div>완벽<strong>${t.perfect}</strong></div><div>좋아요<strong>${t.good}</strong></div><div>아쉬움<strong>${t.miss}</strong></div></div>${advice(p)}${freshBadges(got)}
    <p>${n === all ? '아주 잘했어요. 이제 다른 동작도 해 보세요.' : `${drillTip(p.style, drill!, d.tip)}.`}</p>
    <div class="row" style="margin-top:22px"><button class="btn main" data-go>한 번 더</button><button class="btn" id="other">다른 동작</button><button class="btn" id="home">처음으로</button></div><p class="hint">양손을 번쩍 들면 한 번 더 합니다.</p></section>`, true, () => play(0));
  $('#other').onclick = pick; $('#home').onclick = () => { cam.stop(); title(); };
}

// ---------- 처음 배우기 ----------
/** 동작 그림 두 장. 번갈아 보여 주어 움직임을 알려 줍니다. */
function demo(s: Style, l: Lesson): [string, string] {
  const rest = man('PENGUIN'), one = { run: sign(s, 'run'), jump: sign(s, 'jump'), side: icon('left'), duck: sign(s, 'duck'), punch: icon('punch'), pose: man('T') }[l];
  return l === 'side' ? [one, icon('right')] : l === 'run' || l === 'punch' ? [one, mirror(one)] : [rest, one];
}
const lessonName = (l = lesson()!) => drillName(players[0].style, l, DRILLS[l].label);
function lessonIntro() {
  mode = 'intro'; learn = true; lessonAt = null; hudOn(false); scenery(0); const st = players[0].style;
  screen(`<section class="panel"><h2>처음 배우기</h2><p>기본 동작 여섯 가지를 하나씩 따라 하고, 천천히 오는 장애물에서 바로 써 봐요. 3분쯤 걸려요.</p>
    <div class="moves">${LESSON_IDS.map((l) => `<div class="move">${demo(st, l)[l === 'run' || l === 'punch' ? 0 : 1]}${lessonName(l)}</div>`).join('')}</div>
    <div class="row"><button class="btn main" data-go>배우기 시작</button><button class="btn" id="jumpin">건너뛰고 ${from + 1}단계 시작</button><button class="btn" id="home">처음으로</button></div><p class="hint">양손을 번쩍 들고 잠깐 기다려도 시작합니다.</p></section>`, true, () => tryOut(0));
  $('#jumpin').onclick = () => { setLearned(); endLessons(); intro(from); }; $('#home').onclick = leave;
}
function endLessons() { learn = false; lessonAt = null; coach = null; after = null; }
/** 장애물 없이 동작만 따라 해 보기. 해내면 저절로 장애물로 넘어갑니다. */
function tryOut(i: number) {
  if (i >= LESSON_IDS.length) return lessonsDone();
  mode = 'learn'; lessonAt = i; again = false; after = null; hudOn(false); const p = players[0], l = lesson()!, w = words(p.style, l), [a, b] = demo(p.style, l); scenery(stage().theme); p.mark();
  p.tracker.free = l !== 'pose'; p.tracker.pumping = l === 'run'; coach = new Coach(l, p.style, p.tracker.state);
  const cells = l === 'side' ? ['왼쪽', '오른쪽'] : Array.from({ length: coach.goal }, () => '');
  card(`<div class="figure"><div>${a}</div><div hidden>${b}</div></div><h2>${lessonName()}</h2><p>${w.how}.</p><div class="ticks" role="img" aria-label="${coach.goal}번 하면 다음으로 넘어가요">${cells.map((c) => `<i>${c}</i>`).join('')}</div>`, '이 동작 건너뛰기', () => { keepMoves(); tryOut(i + 1); });
}
/** 캐릭터를 가리지 않게 왼쪽에 두는 안내 카드 */
function card(body: string, skip = '', onSkip: (() => void) | null = null) {
  screen(`<section class="panel coach"><p class="nth">${lessonAt! + 1}/${LESSON_IDS.length}</p>${body}<p id="say" aria-live="polite"></p>
    <div class="row small">${onSkip ? `<button class="btn" id="skip">${skip}</button>` : ''}<button class="btn" id="home">그만 배우기</button></div></section>`, false);
  if (onSkip) $('#skip').onclick = onSkip; $('#home').onclick = () => { keepMoves(); leave(); };
}
/** 움직인 횟수를 기록에 더하고, 두 번 더하지 않게 다시 셉니다. */
function keepMoves() { addMoves(records, players[0].moved); players[0].mark(); saveRecords(); }
/** 잠깐 보여 준 뒤에 저절로 넘어갑니다. */
const soon = (sec: number, f: () => void) => { left = sec; after = f; };
/** 따라 하는 동안 매 프레임 */
function teach(dt: number) {
  if (after) { left -= dt; if (left <= 0) { const f = after; after = null; f(); } return; }
  const p = players[0], c = coach!, l = lesson()!, w = words(p.style, l), f = document.querySelectorAll<HTMLElement>('.coach .figure > div'), odd = Math.floor(performance.now() / (l === 'run' || l === 'punch' ? 450 : 900)) % 2 === 1;
  f[0].hidden = odd; f[1].hidden = !odd;
  if (c.update(p.tracker.state, dt)) audio.sfx.good();
  document.querySelectorAll('.ticks i').forEach((e, i) => e.classList.toggle('on', l === 'side' ? [c.sides.left, c.sides.right][i] : i < c.n));
  const pass = c.stuck > STUCK.pass, say = !p.eye.landmarks ? '화면 안으로 들어와 주세요.' : c.done ? `좋아요! ${w.when}.` : pass ? `괜찮아요, 장애물에서 다시 해 봐요. ${w.when}.` : l === 'side' && c.n === 2 ? '가운데로 돌아와요.' : c.stuck > STUCK.help ? `${w.help}.` : '';
  const e = $('#say'); if (e.textContent !== say) e.textContent = say;
  if (c.done || pass) { if (c.done) { audio.sfx.perfect(1); p.celebrate(); } keepMoves(); coach = null; soon(2.6, () => play(0)); }
}
/** 장애물을 지난 뒤: 하나라도 해내면 다음 동작으로, 모두 놓치면 까닭을 알려 주고 한 번만 더 */
function lessonResult() {
  const p = players[0], t = p.tally, ok = t.perfect + t.good > 0, next = () => tryOut(lessonAt! + 1), w = words(p.style, lesson()!); keepMoves(); mode = 'learn'; coach = null; if (ok) p.celebrate();
  const retry = !ok && !again, tip = p.hints.at(-1);
  card(`<h2>${ok ? '잘했어요!' : retry ? '한 번 더 해 봐요' : '괜찮아요!'}</h2><p>${ok ? (lessonAt! + 1 < LESSON_IDS.length ? `다음은 ${lessonName(LESSON_IDS[lessonAt! + 1])}예요.`.replace(/([가-힣])예요/, (_, c: string) => c + ((c.charCodeAt(0) - 0xac00) % 28 ? '이에요' : '예요')) : '기본 동작을 모두 해 봤어요.') : retry ? `${tip ? `${tip} ` : ''}${w.when}.` : '게임을 하면서 차차 익숙해져요. 다음 동작으로 넘어갈게요.'}</p>`);
  if (retry) again = true; soon(ok ? 2 : 3.5, retry ? () => play(0) : next);
}
function lessonsDone() {
  mode = 'intro'; setLearned(); endLessons(); hudOn(false); scenery(LEVELS[from].theme); audio.sfx.clear(); for (let k = 0; k < 3; k++) players[0].celebrate();
  screen(`<section class="panel"><h2>기본 동작을 모두 배웠어요!</h2><p>이제 진짜 하늘길을 달려 봐요. 새로운 장애물은 단계를 시작할 때마다 그림으로 알려 드려요.</p>
    <div class="row" style="margin-top:22px"><button class="btn main" data-go>${from + 1}단계 시작</button><button class="btn" id="redo">다시 배우기</button><button class="btn" id="home">처음으로</button></div><p class="hint">양손을 번쩍 들고 잠깐 기다려도 시작합니다. 더 연습하고 싶으면 첫 화면의 “동작 연습하기”에서 하나씩 고를 수 있어요.</p></section>`, true, () => intro(from));
  $('#redo').onclick = lessonIntro; $('#home').onclick = leave;
}

/** 그만두기: 수업 중이면 순위판으로, 아니면 처음 화면으로 */
function leave() { if (klass) classHome(); else { cam.stop(); title(); } }
async function setup(n: 1 | 2) {
  audio.unlock(); mode = 'setup'; set = false; seat(n); players.forEach((p) => { p.tracker.free = true; p.tracker.pumping = false; }); rounds = []; goals = []; tempo = new Tempo(); fitFrom = 0; swapUntil = klass ? performance.now() + 4000 : 0;
  const spots = players.map((p) => `<div class="spot p${p.id}">${duo() ? `<strong>${NAMES[p.id]}</strong>` : ''}<div class="meter"><i></i></div><p></p><label class="how">움직임 방식 <select data-how="${p.id}">${STYLE_IDS.map((s) => `<option value="${s}" ${s === p.style ? 'selected' : ''}>${STYLES[s].label}</option>`).join('')}</select></label></div>`).join('');
  screen(`<section class="panel setup"><div class="cam"><canvas id="setcam" width="${duo() ? 1280 : 640}" height="${duo() ? 720 : 480}"></canvas></div><div>
    ${klass ? `<h2>${esc(whoName(who!))} 차례</h2><h3 id="step">준비 자세</h3>` : '<h2 id="step">준비 자세</h2>'}<p id="msg">카메라와 동작 인식을 준비하고 있어요.</p>${spots}
    <p id="far"></p>
    <div class="opt" id="devs" hidden><span>카메라 선택</span><select></select></div>
    <div class="row" style="margin-top:20px"><button class="btn" id="skip" hidden>건너뛰기</button>${klass ? '<button class="btn" id="absent">이번 차례 건너뛰기</button>' : ''}<button class="btn" id="back">${klass ? '순위판' : '처음으로'}</button></div>
    <p class="hint">카메라 영상은 이 컴퓨터 안에서만 분석하고 저장하지 않습니다.${solo() && !klass ? ` 점수와 배지는 “${esc(solo()!.name)}” 이름으로 쌓여요.` : ''}</p></div></section>`);
  const far = () => { const sit = players.filter((p) => p.style === 'chair').length, chair = '의자에 앉으면 머리부터 허리까지, 그리고 위와 옆으로 뻗은 두 팔이 보여야 해요. 바퀴 달린 의자는 움직이지 않게 고정해 주세요.'; $('#far').textContent = duo() ? `한 칸에 한 명씩 들어가 주세요. 머리부터 발끝까지 보이도록 3m쯤 떨어지고, 팔을 벌려도 닿지 않게 해 주세요.${sit ? ` ${chair}` : ''}` : sit ? chair : '머리부터 발끝까지 보이도록 2~3m 떨어져 주세요. 무릎까지만 보여도 할 수 있어요.'; };
  far(); document.querySelectorAll<HTMLSelectElement>('[data-how]').forEach((s) => (s.onchange = () => { const i = Number(s.dataset.how), v = s.value as Style; setStyle(i, v); players[i].style = v; fitFrom = 0; $('#skip').hidden = true; $('#far').hidden = false; $('#step').textContent = '준비 자세'; far(); }));
  $('#back').onclick = leave; if (klass) $('#absent').onclick = skipTurn; $('#skip').onclick = () => players.forEach((p) => p.tracker.fitSquat(true));
  try {
    if (!(klass && cam.live)) await cam.open(store.get('camera', '') || undefined, testVideo, duo()).catch((e) => { if (store.get('camera', '')) { store.set('camera', ''); return cam.open(undefined, null, duo()); } throw e; });
    if (mode !== 'setup') return cam.stop();
    void listCameras();
  } catch (e) {
    const n = (e as DOMException).name;
    return fail(n === 'NotAllowedError' ? '카메라 사용이 막혀 있어요. 주소창의 카메라 아이콘에서 허용한 뒤 다시 시도해 주세요.' : n === 'NotFoundError' ? '연결된 웹캠을 찾지 못했어요. 웹캠을 연결한 뒤 다시 시도해 주세요.' : '카메라를 열지 못했어요. 다른 앱이 카메라를 쓰고 있다면 종료한 뒤 다시 시도해 주세요.');
  }
  try { for (const p of players) await p.eye.loadModel(); await syncMasks(); if (mode === 'setup') $('#msg').textContent = duo() ? '먼저 기준 자세를 맞출게요. 두 사람 모두 끝나면 시작해요.' : '먼저 기준 자세를 맞출게요.'; }
  catch (e) { console.error(e); fail('동작 인식 모델을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.'); }
}
function fail(msg: string) {
  if (mode !== 'setup') return;
  const m = $('#msg'); m.className = 'err'; m.textContent = msg;
  const b = document.createElement('button'); b.className = 'btn main'; b.textContent = '다시 시도'; b.onclick = () => void setup(duo() ? 2 : 1); $('#back').before(b);
}
async function listCameras() {
  const list = await cam.devices(), box = document.querySelector<HTMLElement>('#devs'); if (!box || list.length < 2) return;
  const s = box.querySelector('select')!; box.hidden = false;
  const now = (cam.video.srcObject as MediaStream | null)?.getVideoTracks()[0]?.getSettings().deviceId;
  list.forEach((d, i) => s.add(new Option(d.label || `카메라 ${i + 1}`, d.deviceId, false, d.deviceId === now)));
  s.onchange = () => { store.set('camera', s.value); fitFrom = 0; players.forEach((p) => p.tracker.resetCalibration()); void cam.open(s.value, null, duo()); };
}
let fitFrom = 0;
/** 준비 화면: 선수마다 자기 칸 가운데에서 잠깐 멈추면 기준 자세를 잡고, 한 번 앉아 보면 앉기 기준을 맞춥니다. */
function calibrate(p: Player, now: number) {
  const tr = p.tracker, lm = p.eye.landmarks, box = document.querySelector(`.spot.p${p.id}`)!;
  if (now < swapUntil) { box.querySelector('p')!.textContent = `자리를 바꿔 주세요. ${Math.ceil((swapUntil - now) / 1000)}초 뒤에 시작해요.`; return; } /* 앞 사람의 몸에 맞추지 않게 */
  let done = 0; const fitting = !!tr.base, was = tr.squat.done;
  if (fitting) { tr.update(lm, p.eye.world, p.eye.aspect, now); done = tr.fitSquat(fitFrom > 0 && now - fitFrom > FIT.waitMs); if (tr.squat.done && !was) audio.sfx.good(); } else { done = tr.calibrate(lm, p.eye.aspect, now); if (tr.base) audio.sfx.good(); }
  box.querySelector<HTMLElement>('i')!.style.width = `${done * 100}%`;
  box.querySelector('p')!.textContent = tr.squat.done ? '준비 완료!' : fitting && lm ? p.style === 'chair' ? (done >= 0.9 ? '아주 좋아요. 이제 몸을 펴세요!' : '편한 만큼 몸을 앞으로 숙여 주세요. 숙이기 어려우면 두 손으로 머리를 감싸도 돼요.') : (done >= 0.9 ? '아주 좋아요. 이제 일어서세요!' : '엉덩이를 낮춰 끝까지 앉아 주세요. 앉기 기준을 내 몸에 맞출게요.') : !lm ? (duo() ? `${p.id ? '오른쪽' : '왼쪽'} 칸에 서 주세요.` : '카메라 앞에 서 주세요.') : tr.offCenter ? `${duo() ? '칸' : '화면'} 가운데로 와 주세요. ${tr.offCenter > 0 ? '왼쪽' : '오른쪽'}으로 조금만 움직이면 돼요.` : done > 0 ? '좋아요, 그대로 가만히 있어 주세요.' : '몸이 잘 보이게 서서 잠깐 멈춰 주세요.';
}
function drawSetup() {
  const c = $<HTMLCanvasElement>('#setcam'), g = c.getContext('2d')!, w = c.width / players.length; g.clearRect(0, 0, c.width, c.height);
  players.forEach((p, i) => p.drawMirror(g, i * w, w, c.height, true));
  if (duo()) { g.fillStyle = '#1c2250'; g.fillRect(w - 5, 0, 10, c.height); }
}

const UP = () => (duo() ? '두 사람 모두 양손을 번쩍 들고' : '양손을 번쩍 들고');
function intro(i: number) {
  mode = 'intro'; level = i; const lv = LEVELS[i]; hudOn(false); scenery(LEVELS[i].theme);
  const acts: Action[] = ['run', ...new Set(lv.kinds.map((k) => ACTION[k]))], fresh = new Set(i ? lv.fresh.map((k) => ACTION[k]) : []);
  const before = new Set<Action>(LEVELS.slice(0, i).flatMap((l) => l.kinds.map((k) => ACTION[k])));
  const name: Record<Action, string> = { run: '제자리 뛰기', jump: '점프', duck: '앉기', left: '왼쪽으로', right: '오른쪽으로', pose: '모양 따라 하기', punch: '펀치', duckL: '앉아서 옆으로', duckR: '앉아서 옆으로', quiz: '정답 쪽으로', boss: '대장 로봇' };
  const st = players.every((p) => p.style === players[0].style) ? players[0].style : 'full', had = LEVELS.slice(0, i), tile = (svg: string, label: string, isNew: boolean) => `<div class="move ${isNew ? 'new' : ''}">${svg}${label}</div>`;
  const extra = (lv.chains ? tile(`<div class="two">${sign(st, 'jump')}${sign(st, 'duck')}</div>`, '두 개 연속', !had.some((l) => l.chains)) : '') + (lv.moving ? tile(icon('look'), '움직이는 벽', !had.some((l) => l.moving)) : '') + (lv.boss ? tile(icon('boss'), '마지막에 대장 로봇', false) : '');
  screen(`<section class="panel"><h2>${i + 1}단계 ${lv.name}</h2>${st === 'full' ? `<p>${lv.sub}. 화살표 길에서는 제자리에서 힘껏 뛰어요.</p>` : ''}${team ? '<p>두 사람의 점수를 더해 목표를 넘기면 성공이에요. 목표는 화면 위에 나와요.</p>' : ''}${guides()}
    <div class="moves">${acts.filter((a) => a !== 'duckL' && !(st === 'chair' && a === 'duckR')).map((a) => tile(sign(st, a), move(st, a, name[a]), fresh.has(a) && !before.has(a))).join('')}${extra}</div>
    <div class="row"><button class="btn main" data-go>출발</button><button class="btn" id="home">처음으로</button></div>
    <p class="hint">${UP()} 잠깐 기다려도 출발합니다.</p></section>`, true, () => play(i));
  $('#home').onclick = () => { cam.stop(); title(); };
}

function play(i: number) {
  level = i; const lv = stage(); const seed = (Math.random() * 1e9) | 0, few = klass ? SIZE[klass.activity.size].quiz : undefined, poses = [...LESSON_POSES]; course = lesson() ? buildCourse(lv, 'easy', seed, () => poses.shift() ?? 'T') : quiz === 'mine' ? layQuiz(packQuestions(pack!, seed, few), lv, pace) : quiz ? buildQuiz(quiz, pace, seed, few) : buildCourse(lv, pace, seed, nextPose); scenery(lv.theme);
  players.forEach((p) => { p.begin(course.obstacles, course.speed); p.onVerdict = (v) => { if (adaptive()) { tempo.note(v); drawStage(); } }; });
  goal = !team ? 0 : quiz ? teamQuizGoal(course.obstacles.length) : teamGoal(course.obstacles); reached = false;
  tempo.next(); speed = course.speed * (adaptive() ? tempo.at(players[0].upcoming) : 1);
  screen(''); hudOn(true); drawStage(); countdown(() => audio.startMusic(lv.theme));
}
function drawStage() { $('#stage').innerHTML = lesson() ? `배우기 ${lessonAt! + 1}/${LESSON_IDS.length}<small>${lessonName()}</small>` : klass ? esc(whoName(who!)) : quiz ? `${esc(quizName())} 퀴즈` : `${drill ? `${drillName(players[0].style, drill, DRILLS[drill].label)} 연습` : `${level + 1}단계`}${adaptive() ? `<small>빠르기 ${Math.round(tempo.rate * 100)}%</small>` : ''}`; }
/** 협동 점수판: 두 사람이 모은 것과 목표 */
function drawTeam() {
  const n = together(), e = $('#teambar'), text = `함께 ${n.toLocaleString()} / 목표 ${goal.toLocaleString()}${quiz ? '문제' : ''}`; if (e.textContent !== text) { e.textContent = text; e.style.setProperty('--at', `${Math.min(1, n / goal) * 100}%`); }
  if (n >= goal && !reached) { reached = true; e.classList.add('done'); audio.sfx.clear(); cheer(null); }
}
function countdown(then?: () => void) {
  mode = 'count'; quality.pause(); let n = 3; clearInterval(countTimer);
  const tick = () => { if (n > 0) { $('#count').textContent = String(n--); audio.sfx.count(false); } else { clearInterval(countTimer); $('#count').textContent = ''; audio.sfx.count(true); mode = 'play'; players.forEach((p) => (p.lostSince = 0)); then?.(); } };
  tick(); countTimer = window.setInterval(tick, 750);
}
function pause(msg = '잠깐 쉬는 중') {
  if (mode !== 'play' && mode !== 'count') return;
  clearInterval(countTimer); $('#count').textContent = ''; mode = 'paused'; audio.stopMusic(); voice.hush();
  const go = () => { screen(''); countdown(() => audio.startMusic(stage().theme)); };
  screen(`<section class="panel" style="max-width:560px"><h2>${msg}</h2><p>준비되면 ${duo() ? '두 사람 모두 ' : ''}양손을 번쩍 들거나 단추를 눌러 주세요.</p><div class="row" style="margin-top:22px"><button class="btn main" data-go>이어서 하기</button><button class="btn" id="home">그만하기</button></div></section>`, true, go);
  $('#home').onclick = () => { if (!duo() && !klass) { addMoves(records, players[0].moved); saveRecords(); } leave(); }; // 중간에 그만두어도 움직인 횟수는 남깁니다.
}

function finishLevel() {
  mode = 'result'; audio.stopMusic(); audio.sfx.clear(); hudOn(false);
  if (lesson()) return lessonResult();
  if (klass) return classResult();
  if (quiz) return quizResult();
  if (drill) return drillResult();
  rounds.push([players[0].tally.score, players[1]?.tally.score ?? 0]);
  const last = level === LEVELS.length - 1; if (team) return teamResult(last);
  const go = () => (last ? finale() : intro(level + 1));
  if (duo()) roundResult(last, go); else soloResult(last, go);
  $('#again').onclick = () => { rounds.pop(); play(level); };
}
function soloResult(last: boolean, go: () => void) {
  const p = players[0], t = p.tally, n = stars(t), s = p.moved, had = records.stages[level].score;
  addMoves(records, s); if (p.obstacles.at(-1)!.kind === 'boss' && p.obstacles.at(-1)!.verdict === 'perfect') records.bosses++;
  const best = addStage(records, level, t) && had > 0, got = award(records, today(), { stage: t }); saveRecords();
  for (let k = 0; k < 3; k++) p.celebrate();
  screen(`<section class="panel"><h2>${solo() ? `${esc(solo()!.name)}, ` : ''}${level + 1}단계 완주!</h2><div class="stars" aria-label="별 ${n}개">${'<b>★</b>'.repeat(n)}${'★'.repeat(3 - n)}</div>
    <div class="stats"><div>${best ? '최고 점수!' : '점수'}<strong>${t.score.toLocaleString()}</strong></div><div>완벽<strong>${t.perfect}</strong></div><div>좋아요<strong>${t.good}</strong></div><div>아쉬움<strong>${t.miss}</strong></div><div>최고 콤보<strong>${t.best}</strong></div>
    ${moved(p).join('')}</div>${advice(p)}${freshBadges(got)}
    <div class="row"><button class="btn main" data-go>${last ? '최종 결과 보기' : '다음 단계'}</button><button class="btn" id="again">다시 하기</button></div><p class="hint">양손을 번쩍 들어도 넘어갑니다. 숨을 고르고 천천히 하세요.</p></section>`, true, go);
}
/** 협동 결과: 모은 점수와 목표, 두 사람이 보탠 만큼 */
const shared = (sum: number, goal: number, unit: string, part: (i: 0 | 1) => number) => `<div class="shared"><strong>${sum.toLocaleString()}${unit}</strong><span>목표 ${goal.toLocaleString()}${unit}</span><div class="both">${([0, 1] as const).map((i) => `<i class="p${i}" style="flex:${part(i)}"></i>`).join('')}<i style="flex:${Math.max(0, goal - sum)}"></i></div><div class="parts"><span class="p0">${NAMES[0]} ${part(0).toLocaleString()}${unit}</span><span class="p1">${NAMES[1]} ${part(1).toLocaleString()}${unit}</span></div></div>`;
function teamResult(last: boolean) {
  goals.push(goal); const r = rounds.at(-1)!, sum = r[0] + r[1], ok = sum >= goal, go = () => (last ? finale() : intro(level + 1)), again = () => { rounds.pop(); goals.pop(); play(level); }; if (ok) cheer(null);
  const next = last ? '최종 결과 보기' : '다음 단계';
  screen(`<section class="panel"><h2>${ok ? `${level + 1}단계 목표 달성!` : `아쉬워요, ${(goal - sum).toLocaleString()}점만 더!`}</h2>${shared(sum, goal, '점', (i) => r[i])}
    ${ok ? '<p>둘이 힘을 합쳐 해냈어요.</p>' : players.map((p) => { const a = advice(p); return a && a.replace('<p>', `<p>${NAMES[p.id]}: `); }).join('')}
    <div class="row" style="margin-top:22px"><button class="btn main" data-go>${ok ? next : '다시 도전하기'}</button><button class="btn" id="else">${ok ? '이 단계 다시 하기' : next}</button></div><p class="hint">두 사람 모두 양손을 번쩍 들면 ${ok ? '넘어갑니다' : '다시 도전합니다'}. 숨을 고르고 천천히 하세요.</p></section>`, true, ok ? go : again);
  $('#else').onclick = ok ? again : go;
}
function teamFinale() {
  const sum = totals(rounds), done = rounds.filter((r, i) => r[0] + r[1] >= goals[i]).length, all = done === rounds.length, got = award(records, today(), { team: all }); saveRecords(); if (all) { cheer(null); audio.sfx.clear(); }
  screen(`<section class="panel"><h2>${all ? '모든 목표를 이뤘어요!' : `목표 ${rounds.length}개 중 ${done}개 달성`}</h2>${shared(sum[0] + sum[1], goals.reduce((a, b) => a + b, 0), '점', (i) => sum[i])}
    <table class="rounds"><tr><th>단계</th><th>함께 모은 점수</th><th>목표</th><th>결과</th></tr>${rounds.map((r, i) => `<tr><th>${from + i + 1}단계 ${LEVELS[from + i].name}</th><td>${(r[0] + r[1]).toLocaleString()}</td><td>${goals[i].toLocaleString()}</td><td>${r[0] + r[1] >= goals[i] ? '달성' : '다음에 다시'}</td></tr>`).join('')}</table>${freshBadges(got)}
    <div class="row"><button class="btn main" id="rematch">처음부터 다시 하기</button><button class="btn" id="home">처음으로</button></div></section>`);
  $('#rematch').onclick = () => { rounds = []; goals = []; intro(from); }; $('#home').onclick = () => { cam.stop(); title(); };
}
const cheer = (w: Winner) => { for (let k = 0; k < 3; k++) players.forEach((p) => { if (w === null || w === p.id) p.celebrate(); }); };
const versus = (score: Round, note: (i: 0 | 1) => string) => { const w = winner(score), side = (i: 0 | 1) => `<div class="p${i} ${w === i ? 'win' : ''}"><span>${NAMES[i]}</span><strong>${score[i].toLocaleString()}</strong><small>${note(i)}</small></div>`; return `<div class="versus">${side(0)}<b>대</b>${side(1)}</div>`; };
function roundResult(last: boolean, go: () => void) {
  const r = rounds.at(-1)!, w = winner(r), sum = totals(rounds), won = wins(rounds); cheer(w);
  screen(`<section class="panel"><h2>${w === null ? `${level + 1}단계 무승부!` : `${level + 1}단계 ${NAMES[w]} 승리!`}</h2>
    ${versus(r, (i) => { const t = players[i].tally; return `완벽 ${t.perfect}, 좋아요 ${t.good}, 아쉬움 ${t.miss}`; })}
    <p>지금까지 총점은 ${sum[0].toLocaleString()} 대 ${sum[1].toLocaleString()}, 이긴 단계는 ${won[0]} 대 ${won[1]}입니다.</p>
    <div class="row" style="margin-top:22px"><button class="btn main" data-go>${last ? '최종 승부 보기' : '다음 단계'}</button><button class="btn" id="again">이 단계 다시 하기</button></div><p class="hint">두 사람 모두 양손을 번쩍 들어도 넘어갑니다.</p></section>`, true, go);
}
function finale() {
  mode = 'final'; if (team) return teamFinale(); if (duo()) return duoFinale();
  const total = totals(rounds)[0], best = Math.max(total, bestOf()), fresh = total >= best && total > 0; setBest(best);
  screen(`<section class="panel"><h2>${fresh ? '최고 기록이에요!' : from ? '끝까지 완주했어요!' : '모든 단계를 완주했어요!'}</h2><div class="stats"><div>이번 점수<strong>${total.toLocaleString()}</strong></div><div>최고 점수<strong>${best.toLocaleString()}</strong></div></div><p>가볍게 걸으면서 숨을 고르고, 다리와 어깨를 쭉 늘려 주세요.</p><div class="row" style="margin-top:22px"><button class="btn main" data-go>처음으로</button></div></section>`, true, () => { cam.stop(); title(); });
}
function duoFinale() {
  const sum = totals(rounds), w = winner(sum), won = wins(rounds), got = award(records, today(), { duo: true }); saveRecords(); cheer(w); audio.sfx.clear();
  const mark = (r: Round) => { const x = winner(r); return x === null ? '무승부' : `<span class="p${x}">${NAMES[x]}</span>`; };
  screen(`<section class="panel"><h2>${w === null ? '최종 무승부!' : `최종 승자는 ${NAMES[w]}!`}</h2>
    ${versus(sum, (i) => `이긴 단계 ${won[i]}개`)}
    <table class="rounds"><tr><th>단계</th><th class="p0">${NAMES[0]}</th><th class="p1">${NAMES[1]}</th><th>승자</th></tr>${rounds.map((r, i) => `<tr><th>${from + i + 1}단계 ${LEVELS[from + i].name}</th><td>${r[0].toLocaleString()}</td><td>${r[1].toLocaleString()}</td><td>${mark(r)}</td></tr>`).join('')}</table>${freshBadges(got)}
    <div class="row"><button class="btn main" id="rematch">다시 대결하기</button><button class="btn" id="home">처음으로</button></div></section>`); // 만세를 부르며 기뻐해도 결과가 넘어가지 않게 단추로만
  $('#rematch').onclick = () => { rounds = []; intro(from); };
  $('#home').onclick = () => { cam.stop(); title(); };
}

function hudOn(on: boolean) { $('#hud').hidden = !on; $('#teambar').hidden = !on || !team; $('#teambar').classList.remove('done'); document.body.classList.toggle('teaming', on && team); document.body.classList.toggle('quizzing', on && !!quiz); document.body.classList.toggle('named', on && !!(quiz || klass)); players.forEach((p) => p.hud(on)); tools(); }
function tools() {
  const t = $('#tools'), on = !$('#hud').hidden; t.innerHTML = '';
  if (!on) return;
  const add = (s: string, f: () => void) => { const b = document.createElement('button'); b.textContent = s; b.onclick = () => { f(); b.blur(); }; t.append(b); };
  add('잠깐 멈춤', () => pause());
  add(`시점: ${VIEWS.find(([v]) => v === view)![1]}`, () => void setView(VIEWS[(VIEWS.findIndex(([v]) => v === view) + 1) % VIEWS.length][0]));
  add(hideRoom ? '방 배경: 숨김' : '방 배경: 보임', () => { hideRoom = !hideRoom; store.set('hideRoom', hideRoom ? '1' : '0'); void syncMasks(); tools(); });
  add(audio.muted ? '소리: 꺼짐' : '소리: 켜짐', () => { audio.setMuted(!audio.muted); if (audio.muted) voice.hush(); tools(); });
  if (quiz && voice.ready()) add(voice.enabled() ? '영어 읽기: 켜짐' : '영어 읽기: 꺼짐', () => { voice.setEnabled(!voice.enabled()); tools(); });
}

// ---------- 단축키 (멈춤, 시점) ----------
addEventListener('keydown', (e) => {
  if (e.repeat) return;
  if (e.code === 'Escape' || e.code === 'KeyP') pause();
  if (e.code === 'KeyV' && !$('#hud').hidden) ($('#tools').children[1] as HTMLButtonElement).click();
});

// ---------- 매 프레임 ----------
/** 새 카메라 화면을 분석합니다. 둘일 때는 한 프레임에 한 명씩 번갈아 보아 화면이 끊기지 않게 합니다. */
function look(now: number) {
  if (mode === 'title' || (mode === 'pick' && !set)) return;
  for (let k = 0; k < players.length; k++) {
    const p = players[(turn + k) % players.length]; if (!p.eye.detect(now)) continue;
    turn = (turn + k + 1) % players.length;
    if (mode === 'setup') calibrate(p, now); else p.tracker.update(p.eye.landmarks, p.eye.world, p.eye.aspect, now);
    break;
  }
  if (mode === 'setup' && cam.video.readyState >= 2) { drawSetup(); if (players.every((p) => p.eye.ready && p.tracker.base)) { // 모두 선 자세를 마친 때부터 앉아 보기를 기다립니다.
    if (quiz) players.forEach((p) => p.tracker.fitSquat(true)); // 퀴즈에는 앉는 동작이 없어 앉아 보기를 하지 않습니다.
    else if (!fitFrom) { fitFrom = now; $('#skip').hidden = false; const tip = klass ? STYLES[players[0].style].guide : ''; /* 수업에서는 단계 소개 없이 바로 뛰므로 여기에서 알려 줍니다. */ $('#far').hidden = !tip; $('#far').textContent = tip; const sit = players.filter((p) => p.style === 'chair').length; $('#step').textContent = !sit ? '한 번 앉아 보세요' : sit === players.length ? '한 번 숙여 보세요' : '한 번 앉거나 숙여 보세요'; $('#msg').textContent = !sit ? '끝까지 앉았다가 일어나면 시작해요.' : '끝나면 바로 시작해요.'; }
    if (players.every((p) => p.tracker.squat.done)) { set = true; if (klass) play(level); else if (quiz) quizIntro(); else if (drill) drillIntro(); else if (learn || (!duo() && !learned() && novice(records, bestOf()))) lessonIntro(); else intro(from); }
  } }
}
/** 양손 번쩍: 멀리 서서도 다음으로 넘어가기. 대결에서는 두 사람이 함께 들어야 합니다. */
function gesture(dt: number) {
  if (!primary || !['intro', 'result', 'paused', 'final'].includes(mode)) return;
  for (const p of players) {
    const y = p.eye.landmarks ? p.tracker.state.poses.Y : 0;
    if (y < 0.3) p.gestureArmed = true;
    p.gestureHold = p.gestureArmed && y > 0.6 ? p.gestureHold + dt : 0;
  }
  const hold = Math.min(...players.map((p) => p.gestureHold)), b = document.querySelector<HTMLElement>('[data-go]');
  if (b) b.style.background = hold ? `linear-gradient(90deg, var(--teal) ${hold * 90}%, var(--sun) 0)` : '';
  if (hold > 1.1) { audio.sfx.good(); primary(); }
}
/** 몸으로 노는 동안 컴퓨터 화면이 꺼지지 않게 합니다. */
const awake = new Awake();
startOffline(() => mode !== 'title'); // 인터넷 없이 하기와 새 버전 알림
let last = performance.now();
function frame(now: number) {
  requestAnimationFrame(frame);
  const real = (now - last) / 1000, dt = Math.min(0.05, real); last = now;
  frames.n++; if (now - frames.t > 1000) { frames = { t: now, n: 0, fps: frames.n * 1000 / (now - frames.t) }; document.documentElement.dataset.fps = frames.fps.toFixed(0); }
  const gone = lost.check(!['title', 'pick', 'result', 'final'].includes(mode)); // 결과 화면은 다음으로 넘어갈 때 알려 줍니다.
  awake.set(!gone && !['title', 'pick', 'paused', 'final'].includes(mode));
  if (!gone) { look(now); gesture(dt); if (mode === 'learn') teach(dt); }
  if (mode === 'play' && quality.tick(real)) { store.set('sky-run-look', String(quality.level)); layout(); }
  if (mode === 'play') {
    speed += (course.speed * (adaptive() ? tempo.at(players[0].upcoming) : 1) - speed) * (1 - Math.exp(-dt / 0.5)); // 갑자기 바뀌지 않게 서서히
    dist += speed * dt;
    for (const p of players) {
      if (p.eye.landmarks) p.lostSince = 0; else { p.lostSince ||= now; if (now - p.lostSince > 1800) pause(duo() ? `${NAMES[p.id]}가 안 보여요` : '화면 안으로 들어와 주세요'); }
      p.step(now, dist, speed);
    }
    if (team) drawTeam();
    const done = Math.min(1, dist / course.length) * 100; $('#fill').style.width = `${done}%`; $('#runner').style.left = `${done}%`;
    if (mode === 'play' && dist >= course.length) finishLevel();
  }
  for (const p of players) p.render({ now, dt, dist, speed, view, mode, hideRoom });
}

document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
if (import.meta.env.DEV) Object.assign(window, { __game: { audio, cam, get players() { return players; }, get mode() { return mode; }, quality, get dist() { return dist; }, set dist(v) { dist = v; }, get course() { return course; }, get rounds() { return rounds; }, get goal() { return goal; }, get tempo() { return tempo; }, get speed() { return speed; }, intro, play, title, setView, finishLevel, get lesson() { return lesson(); }, get coach() { return coach; } } });

(async () => {
  try {
    await kit.load(); renderer = createRenderer($<HTMLCanvasElement>('#gl')); players = [new Player(0, cam, renderer, kit)];
    addEventListener('resize', layout); if (!openLink()) title(); requestAnimationFrame(frame);
    addEventListener('hashchange', () => { if (['title', 'pick'].includes(mode)) { cam.stop(); openLink(); } });
  } catch (e) { console.error(e); screen('<section class="panel"><h2>3D 화면을 열지 못했어요</h2><p>브라우저 설정에서 하드웨어 가속을 켠 뒤 새로 고침해 주세요.</p></section>'); }
})();
