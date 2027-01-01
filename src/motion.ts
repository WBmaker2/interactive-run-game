/** 웹캠 관절 좌표 → 게임 동작(점프·앉기·좌우·달리기·펀치·포즈). 화면과 무관한 순수 로직입니다. */
export interface Pt { x: number; y: number; z: number; visibility?: number }
export type Lane = -1 | 0 | 1;
/** 움직임 방식: 온몸으로 / 점프 없이 조용히(점프 대신 만세) / 의자에 앉아서(팔과 상체만) */
export type Style = 'full' | 'quiet' | 'chair';
export type Arms = [number, number, number, number];
/**
 * 신체 모양. arms = [오른팔 위, 오른팔 아래, 왼팔 위, 왼팔 아래] 각도이고 바깥쪽 수평 = 0°, 위 = 90°, 안쪽 = 180° 입니다.
 * legs: wide = 다리 벌리기, up = 한쪽 무릎 들기 (다리가 화면에 보일 때만 봅니다)
 */
export interface PoseDef { label: string; arms: Arms; legs?: 'wide' | 'up' }
const def = <K extends string>(d: Record<K, PoseDef>) => d;
export const POSES = def({
  Y: { label: '만세!', arms: [60, 66, 60, 66] },
  T: { label: '비행기!', arms: [0, 0, 0, 0] },
  FLEX: { label: '알통!', arms: [0, 90, 0, 90] },
  DISCO: { label: '디스코!', arms: [50, 50, -50, -50] },
  ONEUP: { label: '저요!', arms: [82, 88, -80, -80] },
  CIRCLE: { label: '동그라미!', arms: [42, 128, 42, 128] },
  HIPS: { label: '허리에 손!', arms: [-42, -138, -42, -138] },
  SCARECROW: { label: '허수아비!', arms: [0, -90, 0, -90] },
  EGYPT: { label: '이집트!', arms: [0, 90, 0, -90] },
  PENGUIN: { label: '펭귄!', arms: [-42, -38, -42, -38] },
  SIGN: { label: '한 팔 옆!', arms: [0, 0, -80, -80] },
  TEAPOT: { label: '주전자!', arms: [20, 75, -42, -138] },
  STAR: { label: '별!', arms: [35, 35, 35, 35], legs: 'wide' },
  CRANE: { label: '학다리!', arms: [0, 0, 0, 0], legs: 'up' },
  HERO: { label: '영웅!', arms: [82, 88, -42, -138], legs: 'wide' },
});
export type PoseName = keyof typeof POSES;
export const POSE_NAMES = Object.keys(POSES) as PoseName[];
export const zeroPoses = (v = 0) => Object.fromEntries(POSE_NAMES.map((n) => [n, v])) as Record<PoseName, number>;
export const flipArms = (a: Arms): Arms => [a[2], a[3], a[0], a[1]];
export interface Sample {
  t: number; airborne: boolean; /** 점프로 세기에는 낮은 뜀 */ hop?: boolean; duck: boolean; /** 무릎만 굽힌 것이 아니라 제대로 앉음 */ low: boolean; lane: Lane; offset: number;
  poses: Record<PoseName, number>;
}
export interface MotionState extends Sample {
  visible: boolean; rise: number; run: number;
  steps: number; jumps: number; squats: number; punches: number;
  /** 마지막 발걸음: 들어 올린 발과 시각 */ stepAt: number; stepSide: 'R' | 'L'; cadence: number;
  jumpAt: number; punchAt: number; punchSide: 'R' | 'L';
}
export const T = {
  /** 발목이 보일 때 / 안 보일 때 점프로 인정하는 어깨 상승량(몸통 길이 기준) */ jump: 0.2, jumpNoFeet: 0.26, foot: 0.13, jumpExit: 0.1, jumpMaxMs: 800, center: 0.3, dead: 0.15, duck: 0.32, duckExit: 0.2, /** '제대로 앉음': 어깨와 엉덩이가 함께 내려온 정도 */ low: 0.45, lowHip: 0.3, lane: 0.55, laneExit: 0.33, /** 옆으로 나가 안 보여도 비킨 것으로 이어 주는 시간 */ outMs: 1800, /** 걸음으로 인정하는 양발 높이 차이(발목 절반 + 무릎) */ step: 0.07,
};
/** 개인별 앉기 기준: 시작할 때 앉아 본 깊이의 ratio 만큼만 앉으면 인정합니다. 기본값(T.low)보다 엄격해지지 않고, 무릎만 굽힌 정도(0.38)가 통과할 만큼 느슨해지지도 않습니다. */
export const FIT = { /** 앉아 보기로 인정하는 깊이 */ sh: 0.48, hip: 0.3, /** 이만큼도 못 앉으면 기본 기준을 씁니다 */ least: 0.42, leastHip: 0.25, ratio: 0.8, minLow: 0.385, minHip: 0.24, holdMs: 200, waitMs: 15000 };
/** 팔과 상체로 하는 동작의 기준. 모두 몸통 길이가 단위입니다. */
export const EASY = {
  /** 만세: 두 손목이 코보다 이만큼 위. 앉아서 할 때 손이 머리 가까이에 있으면 머리 감싸기와 헷갈리지 않게 upNear 까지 들어야 합니다. upExit 까지 내려야 다음 만세를 셉니다 */ up: 0.25, upNear: 0.42, upExit: 0.1, upMaxMs: 900,
  /** 숙이기: 코가 내려온 정도 */ bow: 0.28, bowMin: 0.18, bowSeen: 0.16, bowFull: 0.42, ratio: 0.6,
  /** 머리 감싸기: 손목이 코에서 옆, 위, 아래로 이 안에 이만큼 머묾 */ tuck: { side: 0.55, above: 0.4, below: 0.2, ms: 130 },
  /** 기울이기: 어깨가 옮겨 간 정도에 곱해 한 걸음 옮긴 것과 같은 크기로 맞춥니다 */ lean: 2.5, /** 한 팔을 옆으로 뻗었을 때의 자리 */ arm: 0.95,
  /** 팔 흔들기: 두 손목 높이 차이 */ pump: 0.11, /** 의자 자리가 가운데에서 벗어나도 되는 정도 */ center: 0.7,
};
const I = { nose: 0, shL: 11, shR: 12, elL: 13, elR: 14, wrL: 15, wrR: 16, hipL: 23, hipR: 24, knL: 25, knR: 26, anL: 27, anR: 28 };
const vis = (p?: Pt) => (p?.visibility ?? 1) > 0.5;
const deg = 180 / Math.PI;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const angDiff = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

/** 카메라 영상 속 한 사람의 위치. home 은 자기 칸의 가운데 */
export interface Spot { x: number; torso: number; home: number }
/** 2인 대결: 방금 찾은 몸(now)이 사실은 옆 선수(other)인지. last 는 바로 전까지 따라가던 내 위치(놓쳤으면 null) */
export function sameBody(now: Spot, last: Spot | null, other: Spot): boolean {
  if (Math.abs(now.x - other.x) > now.torso * 0.5) return false;
  if (!last || Math.abs(now.x - last.x) > now.torso * 0.5) return true; // 갑자기 옆 선수 자리로 건너뜀
  return Math.abs(now.x - now.home) > Math.abs(other.x - other.home);
}

export interface Base { x: number; sh: number; hip: number; torso: number; foot: number; legs: boolean; nose: number; shX: number }

export function newState(): MotionState {
  return {
    t: 0, visible: false, airborne: false, duck: false, low: false, lane: 0, offset: 0, rise: 0, run: 0,
    poses: zeroPoses(), steps: 0, jumps: 0, squats: 0, punches: 0,
    stepAt: -1e9, stepSide: 'R', cadence: 0, jumpAt: -1e9, punchAt: -1e9, punchSide: 'R',
  };
}

interface Body { x: number; shX: number; nose: number; sh: number; hip: number; torso: number; foot: number; width: number; hips: boolean; legs: boolean; feet: boolean }

function readBody(lm: Pt[], aspect: number): Body {
  const X = (i: number) => (0.5 - lm[i].x) * aspect; // 거울처럼 보이도록 좌우 반전: 본인 오른쪽이 +
  const shX = (X(I.shL) + X(I.shR)) / 2, sh = (lm[I.shL].y + lm[I.shR].y) / 2;
  const hipX = (X(I.hipL) + X(I.hipR)) / 2, hip = (lm[I.hipL].y + lm[I.hipR].y) / 2;
  const hips = vis(lm[I.hipL]) && vis(lm[I.hipR]) && hip < 1.02;
  const legs = hips && [I.knL, I.knR].every((i) => vis(lm[i]) && lm[i].y < 1.02);
  const width = Math.abs(X(I.shL) - X(I.shR));
  const torso = hips ? Math.max(0.05, Math.hypot(shX - hipX, sh - hip)) : Math.max(0.05, width * 1.45);
  const ankles = [I.anL, I.anR].every((i) => vis(lm[i]) && lm[i].y < 1);
  const foot = ankles ? Math.max(lm[I.anL].y, lm[I.anR].y) + torso * 0.12 : 1;
  return { shX, nose: lm[I.nose].y, x: hips ? shX * 0.65 + hipX * 0.35 : shX, sh, hip, torso, foot, width, hips, legs, feet: ankles };
}

/** 팔 각도(정면 기준). 본인 오른팔/왼팔 모두 바깥쪽이 0° */
export function armAngles(lm: Pt[], aspect: number): Arms {
  const a = (i: number, j: number, side: 1 | -1) => Math.atan2(lm[i].y - lm[j].y, side * (lm[i].x - lm[j].x) * aspect) * deg;
  return [a(I.shR, I.elR, 1), a(I.elR, I.wrR, 1), a(I.shL, I.elL, -1), a(I.elL, I.wrL, -1)];
}
/** 다리 모양: 발 사이 너비와 무릎 높이 차이(몸통 길이 기준). 다리가 안 보이면 null */
export function legShape(lm: Pt[], aspect: number, torso: number) {
  if (![I.knL, I.knR, I.anL, I.anR].every((i) => vis(lm[i]) && lm[i].y < 1.02)) return null;
  return { spread: (Math.abs(lm[I.anL].x - lm[I.anR].x) * aspect) / torso, lift: Math.abs(lm[I.knL].y - lm[I.knR].y) / torso };
}
export function poseScore(angles: number[], pose: PoseName, legs: { spread: number; lift: number } | null = null): number {
  const fit = (target: number[]) => {
    const each = target.map((v, i) => clamp(1 - (angDiff(angles[i], v) - 14) / 38, 0, 1));
    return (each.reduce((s, v) => s + v, 0) / 4) * (0.5 + 0.5 * Math.min(...each));
  };
  const p: PoseDef = POSES[pose];
  const arms = Math.max(fit(p.arms), fit(flipArms(p.arms))); // 좌우를 바꿔 해도 인정합니다.
  if (!p.legs || !legs) return arms;
  const leg = p.legs === 'wide' ? clamp((legs.spread - 0.55) / 0.35, 0, 1) : clamp((legs.lift - 0.08) / 0.17, 0, 1);
  return arms * (0.5 + 0.5 * leg);
}

export class MotionTracker {
  style: Style = 'full';
  /** 모양 만들기 벽 앞에서는 만세, 머리 감싸기, 팔 뻗기를 다른 동작으로 읽지 않습니다. */
  free = true;
  /** 앉아서 팔을 흔드는 길에서는 흔드는 팔을 펀치로 세지 않습니다. */
  pumping = false;
  private upArmed = true; private tuckFrom = 0; private hands = false; private offFrom = 0;
  base: Base | null = null;
  state = newState();
  history: Sample[] = [];
  private s: Body | null = null;
  private kneeSign = 0; private flipAt = -1e9; private legMean = 0; private legNow = 0; private bobMean = 0; private stepTimes: number[] = [];
  private ext = { R: [] as { t: number; e: number; f: number; l: number }[], L: [] as { t: number; e: number; f: number; l: number }[] };
  private recent: { t: number; sh: number; hip: number; foot: number; width: number }[] = [];
  /** 준비 자세에서 가운데로부터 벗어난 정도(+ 면 본인 오른쪽으로 치우침). 0 이면 가운데 */
  offCenter = 0;
  private calib: { t: number; b: Body }[] = [];

  /** 이 사람의 앉기 기준과, 지금까지 앉아 본 깊이 */
  need = { low: T.low, hip: T.lowHip };
  squat = { sh: 0, hip: 0, done: false };
  private deep: { t: number; sh: number; hip: number }[] = [];

  resetCalibration() { this.base = null; this.calib = []; this.hands = false; this.upArmed = true; this.need = this.style === 'chair' ? { low: EASY.bow, hip: -Infinity } : { low: T.low, hip: T.lowHip }; this.squat = { sh: 0, hip: 0, done: false }; this.deep = []; }

  /** 앉아 보기: 충분히 앉았다가 일어나면 그 깊이로 기준을 맞춥니다. giveUp 이면 지금까지 본 것으로 끝냅니다. 0~1 진행률 */
  fitSquat(giveUp = false): number {
    const q = this.squat; if (q.done) return 1;
    if (this.style === 'chair') { // 숙여 보기: 숙인 깊이에 맞추거나, 머리를 감싸는 것으로 대신합니다.
      const ok = this.hands || q.sh >= EASY.bowFull;
      if ((ok && !this.state.duck) || giveUp) { q.done = true; if (q.sh >= EASY.bowSeen) this.need.low = clamp(q.sh * EASY.ratio, EASY.bowMin, EASY.bow); return 1; }
      return ok ? 0.9 : clamp(q.sh / EASY.bowFull, 0, 1) * 0.9;
    }
    const deep = q.sh >= FIT.sh && q.hip >= FIT.hip, enough = q.sh >= FIT.least && q.hip >= FIT.leastHip;
    if ((deep && !this.state.duck) || giveUp) {
      q.done = true;
      if (enough) this.need = { low: clamp(q.sh * FIT.ratio, FIT.minLow, T.low), hip: clamp(q.hip * FIT.ratio, FIT.minHip, T.lowHip) };
      return 1;
    }
    return clamp(Math.min(q.sh / FIT.sh, q.hip / FIT.hip), 0, 1) * 0.9;
  }
  /** 잠깐 스친 깊이가 아니라 holdMs 동안 유지한 깊이만 셉니다. 엉덩이가 안 보이면 어깨로만 봅니다. */
  private measureSquat(t: number, sh: number, hip: number) {
    if (this.squat.done) return;
    this.deep.push({ t, sh, hip }); while (this.deep.length > 1 && t - this.deep[1].t >= FIT.holdMs) this.deep.shift();
    if (t - this.deep[0].t < FIT.holdMs) return;
    const s = Math.min(...this.deep.map((v) => v.sh)), h = Math.min(...this.deep.map((v) => v.hip));
    const depth = (a: number, b: number) => Math.min(a / FIT.sh, b / FIT.hip); // 허리만 숙인 것이 앉기를 가리지 않게 둘 중 덜 내려간 쪽으로 견줍니다.
    if (depth(s, h) > depth(this.squat.sh, this.squat.hip)) { this.squat.sh = s; this.squat.hip = h; }
  }

  /** 준비 자세를 일정 시간 유지하면 기준 자세를 잡습니다. 0~1 진행률을 돌려줍니다. */
  calibrate(lm: Pt[] | null, aspect: number, t: number, holdMs = 1800): number {
    if (!lm || !vis(lm[I.shL]) || !vis(lm[I.shR])) { this.calib = []; return 0; }
    const b = readBody(lm, aspect);
    const chair = this.style === 'chair';
    this.offCenter = Math.abs(b.x) > (chair ? EASY.center : T.center) * b.torso ? b.x / b.torso : 0;
    if (this.offCenter) { this.calib = []; return 0; }
    this.calib.push({ t, b });
    const c0 = this.calib[0].b;
    if (Math.abs(b.sh - c0.sh) > c0.torso * 0.15 || Math.abs(b.x - c0.x) > c0.torso * 0.2) { this.calib = []; return 0; }
    const p = (t - this.calib[0].t) / holdMs;
    if (p >= 1) {
      const med = (f: (b: Body) => number) => this.calib.map((c) => f(c.b)).sort((x, y) => x - y)[this.calib.length >> 1];
      this.base = { x: chair ? med((v) => v.x) : 0 /* 카메라 가운데 = 길 가운데. 의자는 옮기기 어려우니 앉은 자리 */, shX: med((v) => v.shX), nose: med((v) => v.nose), sh: med((v) => v.sh), hip: med((v) => v.hip), torso: med((v) => v.torso), foot: med((v) => v.foot), legs: b.legs };
      this.calib = []; this.s = null; this.bobMean = this.base.sh; this.stepTimes = []; this.history = []; this.recent = [];
      Object.assign(this.state, { airborne: false, duck: false, low: false, lane: 0, rise: 0 });
    }
    return clamp(p, 0, 1);
  }

  update(lm: Pt[] | null, world: Pt[] | null, aspect: number, t: number): MotionState {
    const st = this.state, base = this.base;
    st.visible = !!lm && vis(lm[I.shL]) && vis(lm[I.shR]);
    if (!st.visible || !lm || !base) {
      // 크게 비켜서서 화면 밖으로 나간 동안에도 비킨 쪽에 있는 것으로 이어서 기록합니다.
      if (base && st.lane !== 0 && t - st.t < T.outMs) { this.history.push({ t, airborne: false, duck: false, low: false, lane: st.lane, offset: st.offset, poses: zeroPoses() }); }
      return st;
    }
    const dt = clamp((t - st.t) / 1000, 0.001, 0.2);
    const raw = readBody(lm, aspect);
    const k = 1 - Math.exp(-dt * 38); // 떨림만 살짝 줄이고 지연은 거의 없게
    const s = (this.s ??= { ...raw });
    for (const key of ['x', 'shX', 'nose', 'sh', 'hip', 'torso', 'foot', 'width'] as const) s[key] += (raw[key] - s[key]) * k;
    s.hips = raw.hips; s.legs = raw.legs; s.feet = raw.feet;

    if (this.style === 'chair') return this.updateChair(lm, world, aspect, s, base, t, dt, st);
    const rise = (base.sh - s.sh) / base.torso;
    this.updateJump(s, base, rise, t, st); if (this.style === 'quiet') this.updateArmsUp(lm, aspect, base, t, st);
    if (!st.duck && -rise > T.duck) { st.duck = true; st.squats++; }
    else if (st.duck && -rise < T.duckExit) {
      st.duck = false; // 일어난 직후에는 선 자세를 '평소 높이'로 삼아, 일어서는 동작을 점프로 세지 않습니다.
      this.recent = Array.from({ length: 12 }, (_, i) => ({ t: t - (11 - i) * 33, sh: base.sh, hip: base.hip, foot: base.foot, width: s.width }));
    }
    const hipDown = s.hips ? (s.hip - base.hip) / base.torso : Infinity;
    this.measureSquat(t, -rise, hipDown);
    st.low = st.duck && -rise > this.need.low && hipDown > this.need.hip;
    if (st.duck) this.duckSince ||= t; else this.duckSince = 0;

    st.offset = (s.x - base.x) / base.torso;
    const o = st.offset, side = Math.sign(o) as Lane;
    if (Math.abs(o) > T.lane) st.lane = side;
    else if (st.lane !== 0 && (Math.abs(o) < T.laneExit || side !== st.lane)) st.lane = 0;

    // 앞뒤로 움직여 화면 속 크기와 높이가 달라지면 기준 자세가 따라갑니다. 앉은 채로 오래 있는 것처럼 보여도 자리 이동으로 봅니다.
    const stuck = this.duckSince > 0 && t - this.duckSince > 3500;
    if (!st.airborne && (!st.duck || stuck)) {
      const m = this.middle(), away = Math.abs(base.sh - m.sh) / base.torso > 0.14;
      const a = 1 - Math.exp(-dt / (away || stuck ? 0.5 : 3));
      base.sh += (m.sh - base.sh) * a; base.hip += (m.hip - base.hip) * a; base.foot += (m.foot - base.foot) * a;
      if (!st.duck) base.torso += (s.torso - base.torso) * (1 - Math.exp(-dt / 1.5));
    }

    this.updateRun(lm, s, base, t, dt, st);
    if (this.style === 'quiet' && (st.airborne || st.hop)) this.ext = { R: [], L: [] }; else this.updatePunch(lm, world, t, st);
    const ang = armAngles(lm, aspect);
    const armsOk = [I.elL, I.elR, I.wrL, I.wrR].every((i) => (lm[i].visibility ?? 1) > 0.3);
    st.poses = zeroPoses();
    const legs = legShape(lm, aspect, base.torso);
    if (armsOk) for (const p of POSE_NAMES) st.poses[p] = poseScore(ang, p, legs);
    st.t = t;
    this.record();
    return st;
  }

  record() {
    const { t, airborne, hop, duck, low, lane, offset, poses } = this.state;
    this.history.push({ t, airborne, hop, duck, low, lane, offset, poses });
    while (this.history.length && t - this.history[0].t > 1600) this.history.shift();
  }

  /** 만세: 두 손목이 머리 위로 올라간 순간을 점프처럼 셉니다. 계속 들고만 있으면 한 번입니다. */
  private updateArmsUp(lm: Pt[], aspect: number, base: Base, t: number, st: MotionState) {
    const seen = [I.wrL, I.wrR].every((i) => (lm[i].visibility ?? 1) > 0.3), high = seen ? (lm[I.nose].y - Math.max(lm[I.wrL].y, lm[I.wrR].y)) / base.torso : -1;
    const wide = Math.min(...[I.wrL, I.wrR].map((i) => Math.abs(lm[i].x - lm[I.nose].x))) * aspect > EASY.tuck.side * base.torso, need = this.style === 'chair' && !wide ? EASY.upNear : EASY.up;
    if (high < EASY.upExit) this.upArmed = true;
    if (!st.airborne && this.upArmed && this.free && high > need) { st.airborne = true; this.upArmed = false; st.jumpAt = t; st.jumps++; }
    else if (st.airborne && (high < EASY.upExit || t - st.jumpAt > EASY.upMaxMs)) st.airborne = false;
    st.hop = !st.airborne && this.upArmed && high > 0; st.rise = 0;
  }
  /** 의자에 앉아서: 만세 = 점프, 숙이기나 머리 감싸기 = 앉기, 기울이기나 한 팔 뻗기 = 옆으로, 팔 흔들기 = 뛰기 */
  private updateChair(lm: Pt[], world: Pt[] | null, aspect: number, s: Body, base: Base, t: number, dt: number, st: MotionState) {
    this.updateArmsUp(lm, aspect, base, t, st);
    const ang = armAngles(lm, aspect), W = [I.wrR, I.wrL], armsOk = [I.elL, I.elR, ...W].every((i) => (lm[i].visibility ?? 1) > 0.3), c = EASY.tuck;
    const lean = (s.shX - base.shX) / base.torso, drop = (s.nose - base.nose) / base.torso - 0.75 * lean * lean; // 옆으로 기울일 때 머리가 낮아지는 만큼은 뺍니다.
    const near = armsOk && this.free && !st.airborne && W.every((i) => { const up = (lm[I.nose].y - lm[i].y) / base.torso; return Math.abs(lm[i].x - lm[I.nose].x) * aspect < c.side * base.torso && up < c.above && up > -c.below; });
    if (near) this.tuckFrom ||= t; else this.tuckFrom = 0;
    const tuck = near && t - this.tuckFrom >= c.ms; if (tuck) this.hands = true;
    const was = st.duck; st.duck = !st.airborne && (tuck || drop > this.need.low * (was ? 0.65 : 1)); st.low = st.duck; if (st.duck && !was) st.squats++;
    this.measureSquat(t, drop, Infinity);

    const out = (u: number, f: number, other: number) => u > -28 && u < 42 && f > -38 && f < 48 && other < -35;
    const arm = !armsOk || !this.free || st.duck ? 0 : out(ang[0], ang[1], ang[2]) ? 1 : out(ang[2], ang[3], ang[0]) ? -1 : 0;
    st.offset = arm ? arm * EASY.arm : clamp(lean * EASY.lean, -1.3, 1.3);
    const o = st.offset, side = Math.sign(o) as Lane;
    if (Math.abs(o) > T.lane) st.lane = side; else if (st.lane !== 0 && (Math.abs(o) < T.laneExit || side !== st.lane)) st.lane = 0;

    // 고쳐 앉으면 기준이 천천히 따라갑니다. 4초 넘게 그대로면 자세를 바꾼 것으로 봅니다.
    const away = (st.duck && !tuck) || Math.abs(lean * EASY.lean) > T.laneExit; if (away) this.offFrom ||= t; else this.offFrom = 0;
    if (!st.airborne && !tuck && (!away || t - this.offFrom > 4000)) { const a = 1 - Math.exp(-dt / (away ? 0.5 : 4)); base.nose += (s.nose - base.nose) * a; base.shX += (s.shX - base.shX) * a; base.sh += (s.sh - base.sh) * a; }

    this.stride((lm[I.wrL].y - lm[I.wrR].y) / base.torso, EASY.pump, armsOk && !st.airborne && !st.duck, true, t, dt, st);
    if (st.airborne || st.duck || near || st.hop || this.pumping) this.ext = { R: [], L: [] }; else this.updatePunch(lm, world, t, st); // 팔을 들거나 머리를 감싸는 동작은 펀치가 아닙니다.
    st.poses = zeroPoses(); if (armsOk) for (const p of POSE_NAMES) st.poses[p] = poseScore(ang, p, null);
    st.t = t; this.record(); return st;
  }

  private duckSince = 0;
  /** 최근 1.2초의 가운데 값. 제자리 뛰기의 흔들림에 끌려가지 않는 '평소 높이'입니다. */
  private middle() {
    const r = this.recent, mid = (k: 'sh' | 'hip' | 'foot' | 'width') => r.map((v) => v[k]).sort((a, b) => a - b)[r.length >> 1];
    return { sh: mid('sh'), hip: mid('hip'), foot: mid('foot'), width: mid('width') };
  }

  /** 점프는 '평소 높이에서 갑자기, 두 발이 함께, 잠깐' 올라간 것만 인정합니다. */
  private updateJump(s: Body, base: Base, rise: number, t: number, st: MotionState) {
    if (!st.airborne && (!st.duck || !this.recent.length || t - this.duckSince > 2500)) { this.recent.push({ t, sh: s.sh, hip: s.hip, foot: s.foot, width: s.width }); while (t - this.recent[0].t > 1200) this.recent.shift(); }
    if (this.style === 'quiet') return;
    const r = this.recent, m = this.middle(), up = (m.sh - s.sh) / base.torso, hipUp = (m.hip - s.hip) / base.torso, footUp = (m.foot - s.foot) / base.torso;
    const highs = r.filter((v) => v.t < t - 330).map((v) => (m.sh - v.sh) / base.torso).sort((a, b) => a - b);
    const bob = Math.min(0.2, Math.max(0, highs[Math.floor(highs.length * 0.9)] ?? 0)); // 뛰면서 생기는 평소 흔들림
    const before = r.find((v) => v.t >= t - 300) ?? r[0], sudden = (before.sh - s.sh) / base.torso > 0.13;
    const sameSize = Math.abs(s.width / m.width - 1) < 0.14; // 다가오면 몸이 커지므로 점프와 구분
    st.hop = !st.airborne && !st.duck && up > 0.1 + bob && (before.sh - s.sh) / base.torso > 0.08 && sameSize && t - st.jumpAt > 900;
    const need = s.feet ? T.jump + bob * 0.5 : T.jumpNoFeet + bob;
    if (!st.airborne) {
      const both = s.feet ? footUp > T.foot : true;
      if (r.length > 8 && !st.duck && up > need && rise > T.jumpExit && sudden && sameSize && both && (!s.hips || hipUp > need * 0.6) && t - st.jumpAt > 350) {
        st.airborne = true; st.jumpAt = t; st.jumps++;
      }
    } else if (up < T.jumpExit || t - st.jumpAt > T.jumpMaxMs || (s.feet && footUp < 0.05)) {
      if (t - st.jumpAt > T.jumpMaxMs) this.recent = [{ t, sh: s.sh, hip: s.hip, foot: s.foot, width: s.width }];
      st.airborne = false;
    }
    st.rise = st.airborne ? Math.max(0, s.feet ? Math.min(up, footUp * 1.2) : up) : 0;
  }

  private updateRun(lm: Pt[], s: Body, base: Base, t: number, dt: number, st: MotionState) {
    this.bobMean += (s.sh - this.bobMean) * (1 - Math.exp(-dt / 0.35));
    let d = (s.sh - this.bobMean) / base.torso, th = 0.022;
    if (s.legs) {
      // 정면 카메라에서는 가볍게 뛸 때 무릎이 거의 안 움직여 보이므로, 훨씬 크게 움직이는 발목을 함께 봅니다.
      const knee = (lm[I.knL].y - lm[I.knR].y) / base.torso, ankle = (lm[I.anL].y - lm[I.anR].y) / base.torso;
      this.legNow += ((s.feet ? knee + ankle * 0.5 : knee * 1.6) - this.legNow) * (1 - Math.exp(-dt / 0.02));
      this.legMean += (this.legNow - this.legMean) * (1 - Math.exp(-dt / 0.8)); // 비스듬히 서거나 카메라가 기운 만큼은 빼고 봅니다.
      d = this.legNow - this.legMean; th = T.step;
    }
    this.count(d, th, !st.duck && !st.airborne, s.legs, t, dt, st);
  }
  /** 두 손이나 두 발의 높이 차이가 번갈아 바뀌는 것을 걸음으로 셉니다. */
  private stride(raw: number, th: number, ok: boolean, sided: boolean, t: number, dt: number, st: MotionState) {
    this.legNow += (raw - this.legNow) * (1 - Math.exp(-dt / 0.02)); this.legMean += (this.legNow - this.legMean) * (1 - Math.exp(-dt / 0.8));
    this.count(this.legNow - this.legMean, th, ok, sided, t, dt, st);
  }
  private count(d: number, th: number, ok: boolean, sided: boolean, t: number, dt: number, st: MotionState) {
    const sign = d > th ? 1 : d < -th ? -1 : 0;
    if (sign && sign !== this.kneeSign && ok && t - this.flipAt > 90) {
      // 두 발을 1초 안에 번갈아 들었을 때만 걸음으로 셉니다.
      if (this.kneeSign !== 0 && t - this.flipAt < 1000 && (sided || sign > 0)) { st.steps++; this.stepTimes.push(t); if (sided) { st.stepAt = t; st.stepSide = sign > 0 ? 'R' : 'L'; } }
      this.kneeSign = sign; this.flipAt = t;
    }
    this.stepTimes = this.stepTimes.filter((x) => t - x < 1600);
    const target = clamp(this.stepTimes.length / 1.6 / 2.4, 0, 1);
    st.cadence = this.stepTimes.length / 1.6;
    st.run += (target - st.run) * (1 - Math.exp(-dt * 4));
  }

  private updatePunch(lm: Pt[], world: Pt[] | null, t: number, st: MotionState) {
    if (!world) return;
    for (const side of ['R', 'L'] as const) {
      const [a, b, c] = side === 'R' ? [I.shR, I.elR, I.wrR] : [I.shL, I.elL, I.wrL];
      const S = world[a], E = world[b], W = world[c];
      const len = (p: Pt, q: Pt) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
      const arm = len(S, E) + len(E, W), reach = len(S, W);
      const e = reach / Math.max(arm, 0.01);
      const h = this.ext[side];
      const f = S.z - W.z; // 주먹이 어깨보다 앞으로 나온 거리(m)
      const l = Math.abs(W.y - S.y) / Math.max(reach, 0.01);
      h.push({ t, e, f, l });
      while (h.length && t - h[0].t > 450) h.shift();
      const level = l < 0.62; // 주먹이 어깨 높이 근처
      const was = Math.min(...h.map((v) => v.e)), back = Math.min(...h.map((v) => v.f));
      // 접혀 있던 팔이 짧은 시간에 쭉 펴지면 펀치. 앞으로 뻗은 팔은 z 값으로도 확인합니다.
      const forward = f > 0.24, thrust = f > 0.3 && f - back > 0.2 && e > 0.8; // thrust: 팔을 굽히지 않고 늘어뜨렸다가 바로 내지름
      const lift = this.style === 'chair' && f > 0.36 && e > 0.8 && l < 0.35 && Math.max(...h.map((v) => v.l)) > 0.6; // 무릎에 두었던 손을 앞으로 내지름
      if ((lm[c].visibility ?? 1) > 0.3 && level && t - st.punchAt > (side === st.punchSide ? 420 : 230) && ((e > 0.86 && e - was > 0.13) || (forward && e > 0.74 && e - was > 0.1) || thrust || lift)) {
        st.punchAt = t; st.punchSide = side; st.punches++;
        h.length = 0;
      }
    }
  }
}
