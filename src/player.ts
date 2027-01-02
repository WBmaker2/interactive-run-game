/** 선수 한 명: 관절 인식, 캐릭터와 3D 세계, 점수, 자기 칸의 화면 표시를 묶습니다. 혼자 하면 한 명, 대결이면 두 명입니다. */
import type * as THREE from 'three';
import { Avatar } from './avatar';
import * as audio from './audio';
import { ACTION, adapt, BOSS, goalOf, LATE, WATCH, applyVerdict, settled, judge, newTally, why, type Why, type Action, type Obstacle, type Verdict } from './course';
import { EASY, flipArms, MotionTracker, POSES, T, type PoseDef, type PoseName, type Style } from './motion';
import { cue as cueWord, miss as missWord } from './style';
import { solution } from './quiz';
import * as voice from './say';
import { PoseEye, type Camera } from './pose';
import { drawPoseFigure, World, type Kit, type ViewMode } from './world';

const LABEL: Record<Action, [string, string]> = { jump: ['점프!', '#2f6bff'], duck: ['앉아!', '#a63df5'], left: ['왼쪽!', '#e0357f'], right: ['오른쪽!', '#0f9d6b'], pose: ['포즈!', '#e58a00'], punch: ['펀치!', '#ff5a3c'], run: ['뛰어!', '#d9480f'], duckL: ['앉아서 왼쪽!', '#a63df5'], duckR: ['앉아서 오른쪽!', '#a63df5'], quiz: ['정답 쪽으로!', '#1c2250'], boss: ['연속 펀치!', '#c92a2a'] };
/** 놓친 까닭을 알려 주는 말 */
const HINT: Record<Exclude<Why, 'none'>, string | Partial<Record<Action, string>>> = {
  early: '조금 빨랐어요!', late: '조금 늦었어요!', wrong: '반대쪽이에요!', side: '더 옆으로!', rose: '끝까지 앉아요!', back: '조금 더 버텨요!', hidden: '화면 안에서 해요!',
  weak: { jump: '더 높이!', pose: '모양을 더 크게!', run: '더 빨리 뛰어요!', duck: '더 낮게!', duckL: '더 낮게!', duckR: '더 낮게!' },
};
const hint = (w: Why, a: Action, s: Style) => { if (w === 'none') return null; const own = w === 'weak' ? (a === 'jump' || a === 'duck' || a === 'run' ? missWord(s, a, '') : '') : w === 'side' || w === 'rose' ? missWord(s, w, '') : ''; if (own) return own; const h = HINT[w]; return typeof h === 'string' ? h : h[a] ?? null; };
export const NAMES = ['왼쪽 선수', '오른쪽 선수'];

/** 움직임 방식에 맞는 그림 */
export const sign = (s: Style, a: Action | 'look', color?: string, pose?: PoseName, flip?: boolean) =>
  s !== 'full' && a === 'jump' ? icon('pose', color, 'Y') : s === 'chair' && a === 'duck' ? icon('bow', color) : s === 'chair' && a === 'run' ? icon('pump', color) : icon(a, color, pose, flip);
export function icon(a: Action | 'look' | 'bow' | 'pump', color = '#1c2250', pose: PoseName = 'Y', flip = false) {
  const P: Record<string, string> = {
    run: 'M52 34L46 58M46 58L60 70L52 88M46 58L36 74L20 72M51 38L64 50L74 42M51 38L38 46L32 58', jump: 'M50 32V54M50 54L34 62L40 78M50 54L66 62L60 78M50 37L32 24M50 37L68 24M26 92H74',
    duck: 'M50 48V68M50 68L30 66L34 88M50 68L70 66L66 88M50 53L34 60M50 53L66 60', left: 'M84 50H22M44 26L20 50L44 74', right: 'M16 50H78M56 26L80 50L56 74', 
    duckL: 'M64 52V70M64 70L46 68L50 90M64 70L84 68L80 90M64 56L50 64M64 56L78 64M40 26H12M24 12L10 26L24 40', duckR: 'M36 52V70M36 70L54 68L50 90M36 70L16 68L20 90M36 56L50 64M36 56L22 64M60 26H88M76 12L90 26L76 40',
    bow: 'M34 64L48 42M34 64H62M62 64V88M47 44L62 50L72 40M22 40V90M22 68H34', pump: 'M50 36V64M50 41L34 52L30 32M50 41L66 52L74 68M36 88L38 66H62L64 88',
    look: 'M8 50C26 22 74 22 92 50C74 78 26 78 8 50Z', punch: 'M40 36L36 60M36 60L48 74L46 90M36 60L26 74L16 88M40 40L76 38M40 41L52 54L58 46',
  };
  if (a === 'boss') a = 'punch';
  if (a === 'pose') {
    const d: PoseDef = POSES[pose], [ru, rf, lu, lf] = flip ? flipArms(d.arms) : d.arms, k0 = flip ? -1 : 1;
    const legs = d.legs === 'wide' ? 'M50 60L26 88M50 60L74 88' : d.legs === 'up' ? `M50 60V90M50 60L${50 + k0 * 20} 62L${50 + k0 * 14} 78` : 'M50 60L38 88M50 60L62 88'; const arm = (k: number, u: number, f: number) => { const x = 50 + k * (6 + Math.cos(u / 57.3) * 16), y = 38 - Math.sin(u / 57.3) * 16; return `M${50 + k * 4} 38L${x} ${y}L${x + k * Math.cos(f / 57.3) * 16} ${y - Math.sin(f / 57.3) * 16}`; };
    P.pose = `M50 36V60${legs}${arm(1, ru, rf)}${arm(-1, lu, lf)}`;
  }
  const head: Record<string, [number, number]> = { run: [55, 22], jump: [50, 20], duck: [50, 36], punch: [43, 24], pose: [50, 24], duckL: [64, 40], duckR: [36, 40], look: [50, 50], bow: [62, 32], pump: [50, 22] }, h = head[a];
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><path d="${P[a]}" fill="none" stroke="${color}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>${h ? `<circle cx="${h[0]}" cy="${h[1]}" r="9.5" fill="${color}"/>` : ''}</svg>`;
}

const BONES = [[11, 12], [11, 23], [12, 24], [23, 24], [11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28]];

export class Player {
  eye: PoseEye; tracker = new MotionTracker(); world: World; avatar: Avatar;
  el = document.createElement('section');
  obstacles: Obstacle[] = []; tally = newTally();
  gestureHold = 0; gestureArmed = false; lostSince = 0;
  get style() { return this.tracker.style; }
  /** 바꾸면 기준 자세부터 다시 잡습니다. */
  set style(s: Style) { this.tracker.style = s; this.tracker.resetCalibration(); }
  private start = { jumps: 0, squats: 0, steps: 0, punches: 0 };
  /** 이번 단계에서 움직인 횟수 */
  get moved() { const s = this.tracker.state, a = this.start; return { jumps: s.jumps - a.jumps, squats: s.squats - a.squats, steps: s.steps - a.steps, punches: s.punches - a.punches }; }
  px = 0; /** 판정이 날 때마다 부릅니다(자동 난이도) */ onVerdict: ((v: Verdict) => void) | null = null;
  /** 코스의 원래 속도. 움직이는 벽이 멈추는 자리는 이 속도로 정합니다. */ private base = 8;
  /** 놓친 까닭을 더 지켜보는 장애물과, 이번 단계에서 알려 준 말들 */
  private watch: { ob: Obstacle; tc: number } | null = null; hints: string[] = [];
  private pending: { ob: Obstacle; tc: number }[] = []; private nextOb = 0; private cueFor = -1; private lastSteps = 0; private lastPunches = 0; private jumpT = -1; private jumpSeen = -1e9;

  constructor(readonly id: number, private cam: Camera, renderer: THREE.WebGLRenderer, kit: Kit) {
    this.eye = new PoseEye(cam); this.world = new World(renderer, kit);
    this.avatar = new Avatar(kit, id ? { hoodie: 0xff5a3c, hoodie_dark: 0xc93a22, orange: 0x2f6bff } : {}); this.world.player.add(this.avatar.group);
    this.el.className = 'side';
    this.el.innerHTML = `<div class="play" hidden><div class="score"><span class="who">${NAMES[id]}</span><strong>0</strong><span class="combo"></span></div><div class="cue"></div><div class="pop"></div><div class="run"><span>달리기</span><i><b></b></i></div></div>
      <figure class="mirror" hidden><canvas width="480" height="360"></canvas><figcaption></figcaption></figure>`;
  }
  private $<E extends HTMLElement = HTMLElement>(s: string) { return this.el.querySelector<E>(s)!; }
  hud(on: boolean) { this.$('.play').hidden = !on; this.$('.cue').className = 'cue'; }

  /** 새 단계 시작. 대결에서도 두 선수가 똑같은 장애물을 만나도록 같은 코스를 받아 복사해 씁니다. */
  begin(obs: Obstacle[], speed: number) {
    this.obstacles = obs.map((o) => adapt(o, this.style)); this.tally = newTally(); this.pending = []; this.watch = null; this.hints = []; this.nextOb = 0; this.cueFor = -1; this.lostSince = 0; this.base = speed;
    const s = this.tracker.state; this.lastSteps = s.steps; this.lastPunches = s.punches; this.mark();
    this.world.setCourse(this.obstacles, speed); this.drawScore();
  }
  private drawScore() { this.$('.score strong').textContent = this.tally.score.toLocaleString(); this.$('.combo').textContent = this.tally.combo > 1 ? `${this.tally.combo} 콤보` : ''; }
  private pop(text: string, color: string) { const p = this.$('.pop'); p.textContent = text; p.style.color = color; p.className = 'pop'; void p.offsetWidth; p.className = 'pop on'; }
  celebrate(n = 40) { this.world.burst(this.world.player.position.clone().setY(2.4), n); }

  /** 지금부터 움직인 횟수를 새로 셉니다. */
  mark() { const s = this.tracker.state; this.start = { jumps: s.jumps, squats: s.squats, steps: s.steps, punches: s.punches }; }
  /** 아직 지나지 않은 다음 장애물 */
  get upcoming() { return this.obstacles.find((o) => !o.verdict); }
  /** 장애물 판정과 안내 */
  step(now: number, dist: number, sp: number) {
    const obs = this.obstacles, st = this.tracker.state, stepped = st.steps - this.lastSteps; this.lastSteps = st.steps;
    const zone = obs.find((o) => o.kind === 'sprint' && !o.verdict && dist >= o.start! && dist <= o.d);
    if (zone && stepped > 0) { zone.count = Math.min(goalOf(zone), zone.count! + stepped); audio.sfx.step(zone.count); }
    this.tracker.free = this.upcoming?.kind !== 'pose'; this.tracker.pumping = this.upcoming?.kind === 'sprint';
    const hits = st.punches - this.lastPunches, boss = obs.find((o) => o.kind === 'boss' && !o.verdict && dist >= o.start! && dist <= o.d); this.lastPunches = st.punches;
    if (boss && hits > 0) { boss.count = Math.min(boss.hp!, boss.count! + hits); this.world.hit(boss); audio.sfx.punch(); }
    while (this.nextOb < obs.length && (obs[this.nextOb].start ?? obs[this.nextOb].d) - dist < sp * 1.0) { const ob = obs[this.nextOb++]; this.pending.push({ ob, tc: now + ((ob.d - dist) / sp) * 1000 }); }
    for (const p of this.pending) {
      p.tc = p.ob.d > dist ? now + ((p.ob.d - dist) / sp) * 1000 : p.tc; // 프레임이 밀려도 통과 시각을 정확히
      const v = judge(p.ob, p.tc, now, this.tracker.history, st.punchAt);
      if (v) { p.ob.verdict = v; this.settle(p.ob, v, p.tc); }
    }
    this.pending = this.pending.filter((p) => !p.ob.verdict);
    if (this.watch) { const { ob, tc } = this.watch, h = hint(why(ob, tc, this.tracker.history, st.punchAt), ACTION[ob.kind], this.style); if (h) { this.watch = null; this.hints.push(h); this.pop(h, '#ffffff'); } else if (now > tc + LATE + WATCH) this.watch = null; }
    const up = obs.find((o) => !o.verdict && o.d > dist - 1), cue = this.$('.cue');
    if (up?.quiz && (up.id > 0 || up.d - dist < sp * 6)) { // 퀴즈는 앞 문제를 지나자마자 크게 보여 줍니다.
      if (this.cueFor !== up.id) {
        this.cueFor = up.id; const { q, ask, left, right } = up.quiz, [l, m, r] = [left, q, right].map((t) => { const e = document.createElement('b'), n = [...t].length; e.textContent = t; e.className = n > 14 ? 'long' : n > 6 ? 'mid' : ''; return e.outerHTML; });
        cue.innerHTML = `<div class="q">${m}${ask ? `<small>${ask}</small>` : ''}</div><div class="pick"><span>${icon('left', '#fff')}${l}</span><span>${r}${icon('right', '#fff')}</span></div>`; cue.style.background = ''; cue.className = 'cue quiz on'; if (!this.id) { audio.sfx.cue(); this.read(voice.before(up.quiz)); }
      }
      cue.querySelectorAll('.pick span').forEach((e, i) => e.classList.toggle('on', st.lane === (i ? 1 : -1)));
    } else if (up && !up.quiz && (up.start ?? up.d) - dist < sp * 1.75) {
      const wait = !settled(up, dist, this.base), key = up.id + (wait ? 0.5 : 0);
      if (this.cueFor !== key) {
        this.cueFor = key; const a = ACTION[up.kind], [full, c] = wait ? ['잘 봐!', '#3b4270'] : LABEL[a], t = wait ? full : cueWord(this.style, a, full), then = up.chain === 1 ? ACTION[obs[up.id + 1].kind] : null;
        cue.innerHTML = sign(this.style, wait ? 'look' : a, '#fff', up.pose, up.flip) + (up.pose ? POSES[up.pose].label : a === 'run' || a === 'boss' ? `${t}<div class="dots">${'<i></i>'.repeat(up.hp ?? goalOf(up))}</div>` : t) + (then ? `<div class="then">${sign(this.style, then, '#1c2250')}<span>그다음<br>${cueWord(this.style, then, LABEL[then][0])}</span></div>` : ''); cue.style.background = c; cue.className = `cue on${a === 'boss' ? ' boss' : ''}`;
        if (!this.id) audio.sfx.cue();
      }
      if (up.count !== undefined) cue.querySelectorAll('.dots i').forEach((d, i) => d.classList.toggle('on', i < up.count!));
    } else if (cue.className !== 'cue') cue.className = 'cue';
    this.$('.run b').style.width = `${st.run * 100}%`;
  }
  /** 영어 낱말 읽기. 소리를 껐으면 읽지 않습니다. */
  private read(text: string | null) { if (text && !audio.muted && voice.enabled()) voice.say(text, audio.duck); }
  private settle(ob: Obstacle, v: Verdict, tc: number) {
    const gain = applyVerdict(this.tally, v, this.tracker.state.run, ob.kind === 'boss' ? BOSS.weight : 1); this.drawScore(); this.world.resolve(ob, v); this.onVerdict?.(v); if (ob.quiz && !this.id) this.read(voice.after(ob.quiz));
    if (v === 'miss') { audio.sfx.miss(); const h = ob.quiz ? null : hint(why(ob, tc, this.tracker.history, this.tracker.state.punchAt), ACTION[ob.kind], this.style); if (h) this.hints.push(h); else if (!ob.quiz && ob.kind !== 'boss') this.watch = { ob, tc }; this.pop(ob.quiz ? `정답은 ${solution(ob.quiz)}` : h ?? (ob.kind === 'boss' ? '대장이 버텼어요' : '아쉬워요'), '#ffffff'); return; }
    if (ob.kind === 'bot') audio.sfx.punch();
    if (ob.kind === 'boss') { audio.sfx[v === 'perfect' ? 'boom' : 'good'](); this.pop(`${v === 'perfect' ? '쓰러뜨렸다!' : '도망갔다!'} +${gain}`, v === 'perfect' ? '#ffd23f' : '#7df5df'); if (v === 'perfect') this.celebrate(60); return; }
    if (v === 'perfect') { audio.sfx.perfect(this.tally.combo); this.pop(`${ob.quiz ? '정답!' : '완벽!'} +${gain}`, '#ffd23f'); this.world.burst(this.world.player.position.clone().setY(1.6), 16); }
    else { audio.sfx.good(); this.pop(`${ob.quiz ? '정답!' : '좋아요'} +${gain}`, '#7df5df'); }
  }

  /** 매 프레임: 거울, 캐릭터, 3D 화면 */
  render(o: { now: number; dt: number; dist: number; speed: number; view: ViewMode; mode: string; hideRoom: boolean }) {
    const { now, dt, mode, view } = o, st = this.tracker.state, playing = mode === 'play', moving = playing || mode === 'learn'; // 배우는 중에는 길이 멈춰 있어도 몸은 따라 움직입니다.
    if (!st.visible) { st.airborne = false; st.duck = false; }
    const mir = this.$('.mirror'), show = !['title', 'pick', 'setup'].includes(mode); mir.hidden = !show;
    if (show) {
      const c = this.$<HTMLCanvasElement>('.mirror canvas'), h = this.eye.part === 'full' ? 360 : 600; if (c.height !== h) c.height = h;
      const g = c.getContext('2d')!; g.clearRect(0, 0, c.width, c.height); this.drawMirror(g, 0, c.width, c.height, false, o.hideRoom); mir.lastElementChild!.textContent = this.status();
    }
    if (st.jumpAt !== this.jumpSeen) { this.jumpSeen = st.jumpAt; if (moving) { this.jumpT = 0; audio.sfx.jump(); } }
    if (this.jumpT >= 0) { this.jumpT += dt; if (this.jumpT > 0.68) this.jumpT = -1; }
    const arc = this.jumpT >= 0 ? 4 * 1.2 * (this.jumpT / 0.68) * (1 - this.jumpT / 0.68) : 0, jumpY = Math.max(arc, st.airborne ? st.rise * 0.5 : 0);
    const off = Math.sign(st.offset) * Math.max(0, Math.abs(st.offset) - T.dead); // 가운데 근처의 작은 흔들림은 무시
    const targetX = Math.max(-2.1, Math.min(2.1, off * 2.6)); this.px += ((moving || mode === 'count' ? targetX : 0) - this.px) * (1 - Math.exp(-dt * 14));
    const menu = ['title', 'pick', 'setup', 'intro', 'result', 'final'].includes(mode);
    this.avatar.update({ chair: this.style === 'chair', world: show ? this.eye.world : null, run: st.run, airborne: st.airborne || this.jumpT >= 0, duck: st.duck, jumpY, dt, punch: st.punchAt, punchSide: st.punchSide, running: playing || mode === 'title', cadence: st.cadence, stepAt: st.stepAt, stepSide: st.stepSide });
    this.avatar.group.position.y = 0.02;
    if (view === 'me') this.world.updateMe(this.eye.cutout, this.tracker.base, this.eye.aspect, this.eye.part === 'full' ? 0 : (this.eye.wide.w / this.eye.region.w - 1) * (this.id ? -1 : 1), this.px, st.offset, Math.max(0, jumpY - st.rise * 0.56));
    this.world.update({ dist: o.dist, dt: mode === 'paused' ? 0 : dt, time: now / 1000, px: this.px, jumpY, bodyH: view === 'fps' ? (st.duck ? 0.25 : 0.85) : this.avatar.height, view, speed: playing ? o.speed : 0, menu });
  }
  private status() { const s = this.tracker.state, c = this.style === 'chair'; return !this.eye.landmarks ? '화면 안으로 들어와 주세요' : s.airborne ? (this.style === 'full' ? '점프!' : '만세!') : s.duck ? (c ? '숙이기' : '앉기') : s.lane ? (s.lane < 0 ? '왼쪽' : '오른쪽') : performance.now() - s.punchAt < 400 ? '펀치!' : s.run > 0.3 ? (c ? '팔 흔드는 중' : this.style === 'quiet' ? '걷는 중' : '달리는 중') : c ? '앉아 있는 중' : '서 있는 중'; }

  /** 내 모습과 관절선을 (x0, 0, w, h) 자리에 그립니다. */
  drawMirror(g: CanvasRenderingContext2D, x0: number, w: number, h: number, guide: boolean, hideRoom = false) {
    const v = this.cam.video, s = this.tracker.state, r = this.eye.region, a = this.eye.aspect; if (!r.w) return;
    const dw = Math.max(w, h * a), dh = dw / a, ox = (w - dw) / 2, oy = (h - dh) / 2;
    g.save(); g.translate(x0, 0); g.beginPath(); g.rect(0, 0, w, h); g.clip();
    if (hideRoom && this.eye.cutoutVersion && !guide) { const bg = g.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#2f6bff'); bg.addColorStop(1, '#19b7a6'); g.fillStyle = bg; g.fillRect(0, 0, w, h); const c = this.eye.cutout, cw = c.width * r.w / this.eye.wide.w; g.drawImage(c, this.eye.part === 'right' ? c.width - cw : 0, 0, cw, c.height, ox, oy, dw, dh); }
    else { g.save(); g.translate(w, 0); g.scale(-1, 1); g.drawImage(v, r.x, 0, r.w, r.h, ox, oy, dw, dh); g.restore(); }
    const b = this.tracker.base;
    if (b && !guide) { // 왼쪽·가운데·오른쪽 자리 안내선
      g.strokeStyle = 'rgb(255 255 255 / .75)'; g.setLineDash([8, 8]); g.lineWidth = 3;
      const gap = this.style === 'chair' ? T.lane / EASY.lean : T.lane, mid = this.style === 'chair' ? b.shX : b.x; for (const x of [-gap, gap]) { const X = ox + (0.5 + (mid + x * b.torso) / a) * dw; g.beginPath(); g.moveTo(X, 0); g.lineTo(X, h); g.stroke(); }
      g.setLineDash([]);
    }
    const lm = this.eye.landmarks;
    if (guide) { g.strokeStyle = 'rgb(255 210 63 / .8)'; g.lineWidth = 3; g.setLineDash([10, 8]); g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke(); g.setLineDash([]); }
    if (guide && !lm) { g.strokeStyle = g.fillStyle = 'rgb(255 210 63 / .7)'; drawPoseFigure(g, 'T', w / 2, h * 0.95, h * 0.38, 0.7); }
    if (lm) {
      const P = (i: number) => [ox + (1 - lm[i].x) * dw, oy + lm[i].y * dh] as const, hot = s.airborne || s.duck || s.lane !== 0, u = Math.max(w, h);
      g.lineCap = 'round';
      for (const [col, lw] of [['#1c2250', u / 48], [hot ? '#ffd23f' : this.id ? '#ffb199' : '#3ff0d8', u / 90]] as const) {
        g.strokeStyle = col; g.lineWidth = lw; g.beginPath();
        for (const [p, q] of BONES) if (Math.min(lm[p].visibility, lm[q].visibility) > 0.4) { g.moveTo(...P(p)); g.lineTo(...P(q)); }
        g.stroke();
      }
    }
    g.restore();
  }
}
