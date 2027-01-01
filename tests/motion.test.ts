import { describe, expect, it } from 'vitest';
import { judge } from '../src/course';
import { FIT, MotionTracker, POSES, T, sameBody, poseScore, armAngles, legShape, type PoseDef, type PoseName, type Pt } from '../src/motion';
const A = 4 / 3;
/** 간단한 사람 모형. dx 는 본인 오른쪽(+), dy 는 위(+), 단위는 몸통 길이 */
function body(o: { dx?: number; dy?: number; squat?: number; pose?: PoseName; upperOnly?: boolean; knee?: number; ankle?: number; tilt?: number; zoom?: number } = {}): Pt[] {
  const T = 0.2, cx = 0.5 - ((o.dx ?? 0) * T) / A, sh = 0.35 - (o.dy ?? 0) * T + (o.squat ?? 0) * T, hip = sh + T, p: Pt[] = Array.from({ length: 33 }, () => ({ x: cx, y: 0.2, z: 0, visibility: 1 }));
  const put = (i: number, side: number, x: number, y: number) => { p[i] = { x: cx - (side * x * T) / A, y, z: 0, visibility: 1 }; }; // 본인 오른쪽 = 영상 왼쪽
  const d: PoseDef | null = o.pose ? POSES[o.pose] : null, a = d ? d.arms : [-80, -80, -80, -80];
  for (const [s, S, E, W, H, K, N, u, f] of [[1, 12, 14, 16, 24, 26, 28, a[0], a[1]], [-1, 11, 13, 15, 23, 25, 27, a[2], a[3]]]) {
    put(S, s, 0.35, sh); const ex = 0.35 + Math.cos(u / 57.3) * 0.55, ey = sh - Math.sin(u / 57.3) * 0.55 * T;
    put(E, s, ex, ey); put(W, s, ex + Math.cos(f / 57.3) * 0.5, ey - Math.sin(f / 57.3) * 0.5 * T);
    put(H, s, 0.2, hip); put(K, s, 0.2, hip + 0.16 + (s > 0 ? o.knee ?? 0 : 0) * T); put(N, s, d?.legs === 'wide' ? 0.6 : 0.2, hip + 0.32); if (d?.legs === 'up' && s > 0) put(K, s, 0.4, hip + 0.09);
  }
  if (o.ankle) p[28].y += o.ankle * T; if (o.tilt) { p[26].y += o.tilt * T; p[28].y += o.tilt * T * 2; }
  if (o.zoom) for (const q of p) { q.x = 0.5 + (q.x - 0.5) * o.zoom; q.y = 0.6 + (q.y - 0.6) * o.zoom; }
  if (o.upperOnly) for (let i = 23; i < 33; i++) p[i].visibility = 0.05;
  return p;
}
function ready(o = {}) { const m = new MotionTracker(); let t = 0, p = 0; while (p < 1 && t < 5000) { p = m.calibrate(body(o), A, t); t += 33; } expect(m.base).toBeTruthy(); const feed = (b: Pt[] | null, n: number) => { for (let i = 0; i < n; i++) { m.update(b, b, A, t); t += 33; } return m.state; }; feed(body(o), 5); return { m, feed }; }

describe('동작 인식', () => {
  it('점프와 앉기를 구분하고 한 번씩만 센다', () => {
    const { feed } = ready();
    expect(feed(body({ dy: 0.5 }), 6).airborne).toBe(true); feed(body(), 10);
    expect(feed(body({ squat: 0.7 }), 10)).toMatchObject({ duck: true, airborne: false });
    expect(feed(body(), 10)).toMatchObject({ duck: false, jumps: 1, squats: 1 });
  });
  it('뛰면서 몸이 살짝 흔들리는 정도는 점프가 아니다', () => { const { m, feed } = ready(); for (let i = 0; i < 30; i++) feed(body({ dy: i % 2 ? 0.1 : 0 }), 4); expect(m.state.jumps).toBe(0); });
  it('본인 기준 좌우를 맞게 읽는다', () => { const { feed } = ready(); expect(feed(body({ dx: 0.8 }), 10).lane).toBe(1); expect(feed(body(), 10).lane).toBe(0); expect(feed(body({ dx: -0.8 }), 10).lane).toBe(-1); });
  it('상반신만 보여도 점프·앉기가 된다', () => { const { feed } = ready({ upperOnly: true }); expect(feed(body({ dy: 0.5, upperOnly: true }), 6).airborne).toBe(true); feed(body({ upperOnly: true }), 10); expect(feed(body({ squat: 0.7, upperOnly: true }), 10).duck).toBe(true); });
  it('제자리 뛰기를 센다', () => { const { m, feed } = ready(); for (let i = 0; i < 12; i++) feed(body({ knee: i % 2 ? 0.3 : -0.3 }), 8); expect(m.state.steps).toBeGreaterThan(8); expect(m.state.run).toBeGreaterThan(0.6); });
  it('발을 살짝만 들며 가볍게 뛰어도 걸음을 센다 (한쪽으로 기울어 서도)', () => { // 2026-12-30 사용자가 겪은 문제
    for (const tilt of [0, 0.08]) { const { m, feed } = ready({ tilt }); feed(body({ tilt }), 30); for (let i = 0; i < 90; i++) { const k = Math.sin(i * 0.31); feed(body({ tilt, knee: k * 0.06, ankle: k * 0.18 }), 1); } expect(m.state.steps).toBeGreaterThanOrEqual(7); }
  });
  it('가만히 서 있을 때의 떨림은 걸음이 아니다', () => { const { m, feed } = ready(); let r = 7; const n = () => ((r = (r * 16807) % 2147483647) / 2147483647 - 0.5) * 0.06; for (let i = 0; i < 300; i++) feed(body({ knee: n(), ankle: n() }), 1); expect(m.state.steps).toBe(0); });
  it('모든 신체 모양을 알아보고 서로 헷갈리지 않는다', () => {
    const names = Object.keys(POSES) as PoseName[], score = (a: PoseName | undefined, b: PoseName) => { const p = body({ pose: a }); return poseScore(armAngles(p, A), b, legShape(p, A, 0.2)); };
    for (const a of names) for (const b of names) { const s = score(a, b); if (a === b) expect(s, a).toBeGreaterThan(0.9); else if (a !== 'CRANE' || b !== 'T') expect(s, `${a}를 ${b}로`).toBeLessThan(0.72); } // 학다리는 비행기 팔에 다리만 더한 모양
    names.forEach((n) => expect(score(undefined, n), n).toBeLessThan(0.42));
  });
  it('사람이 사라지면 보이지 않음으로 처리한다', () => { const { feed } = ready(); expect(feed(null, 2).visible).toBe(false); });

  it('크게 비켜서서 화면 밖으로 나가도 비킨 것으로 판정한다', () => { // 2026-12-31 사용자가 겪은 문제
    const { m, feed } = ready(); feed(body({ dx: 1 }), 10); const tc = m.state.t + 600; feed(null, 25);
    expect(judge({ id: 0, kind: 'blockL', d: 0 }, tc, tc + 200, m.history, -1e9)).toBe('perfect');
    expect(judge({ id: 0, kind: 'blockR', d: 0 }, tc, tc + 200, m.history, -1e9)).toBe('miss');
    feed(null, 60); expect(m.history.some((s) => s.t > tc + 1800)).toBe(false); // 오래 안 보이면 더 이어 주지 않는다
  });
  it('가운데에 있다가 사라진 것은 비킨 것이 아니다', () => { const { m, feed } = ready(); feed(body(), 10); const tc = m.state.t + 300; feed(null, 20); expect(judge({ id: 0, kind: 'blockL', d: 0 }, tc, tc + 200, m.history, -1e9)).toBe('miss'); });
  it('옆 선수를 자기로 착각한 것을 가려낸다', () => {
    const at = (x: number, home: number) => ({ x, torso: 100, home });
    expect(sameBody(at(650, 320), at(-20, 320), at(640, 960))).toBe(true); // 화면 밖으로 나간 뒤 옆 선수로 건너뜀
    expect(sameBody(at(640, 960), at(660, 960), at(-20, 320))).toBe(false); // 계속 따라가던 자기 몸
    expect(sameBody(at(640, 320), null, at(640, 960))).toBe(true);
    expect(sameBody(at(330, 320), at(325, 320), at(960, 960))).toBe(false);
    expect(sameBody(at(330, 320), at(325, 320), at(340, 960))).toBe(false); // 착각한 쪽은 자기 자리에서 더 먼 쪽
  });

  // 사용자가 실제로 겪은 문제 (2026-12-30)
  for (const upperOnly of [false, true]) {
    it(`준비 자세 뒤 카메라 쪽으로 다가와도 점프가 아니다 (상반신만=${upperOnly})`, () => {
      const { m, feed } = ready({ upperOnly });
      for (let i = 0; i <= 30; i++) feed(body({ upperOnly, zoom: 1 + i * 0.015 }), 1);
      expect(feed(body({ upperOnly, zoom: 1.45 }), 60).airborne).toBe(false);
      expect(m.state.jumps).toBe(0);
      feed(body({ upperOnly, zoom: 1.45, dy: 0.5 }), 6); expect(m.state.jumps).toBe(1);
    });
    it(`힘차게 제자리 뛰기를 해도 점프가 아니다 (상반신만=${upperOnly})`, () => {
      const { m, feed } = ready({ upperOnly });
      for (let i = 0; i < 300; i++) { const k = Math.sin(i * 0.33); feed(shiftFeet(body({ upperOnly, dy: Math.abs(k) * 0.24, knee: k * 0.4 }), Math.abs(k) * 0.24), 1); }
      expect(m.state.jumps).toBe(0);
    });
  }
  it('연속 장애물: 점프하고 1.15초 안에 앉거나, 앉았다가 바로 점프해도 둘 다 인정한다', () => {
    const near = (m: MotionTracker, a: number, b: number, f: (s: { airborne: boolean; duck: boolean }) => boolean) => m.history.some((s) => s.t >= a && s.t <= b && f(s));
    const a = ready(); a.feed(body(), 30); a.feed(body({ dy: 0.45 }), 8); const t1 = a.m.state.jumpAt; a.feed(body({ dy: 0.1 }), 2); a.feed(body(), 8); a.feed(body({ squat: 0.4 }), 3); a.feed(body({ squat: 0.7 }), 14); expect(near(a.m, t1 + 1000, t1 + 1300, (s) => s.duck)).toBe(true);
    const b = ready(); b.feed(body(), 30); b.feed(body({ squat: 0.7 }), 12); b.feed(body({ squat: 0.3 }), 3); b.feed(body(), 12); b.feed(body({ dy: 0.45 }), 8); expect(b.m.state).toMatchObject({ jumps: 1, squats: 1 });
  });
  it('앉은 채로 옆으로 비켜서면 두 동작이 함께 읽힌다', () => { const { feed } = ready(); feed(body(), 20); for (const k of [1, -1]) { expect(feed(body({ squat: 0.6, dx: 0.8 * k }), 12)).toMatchObject({ duck: true, lane: k }); feed(body(), 20); } });
  it('제대로 앉은 것과 무릎만 살짝 굽힌 것을 구분한다', () => { // 2026-12-31 사용자가 겪은 문제
    const at = (squat: number, dx = 0.8) => { const { feed } = ready(); feed(body(), 20); return feed(body({ squat, dx }), 6).low; };
    expect([0, 0.25, 0.38].map((q) => at(q))).toEqual([false, false, false]); expect([0.55, 0.7, 0.9].map((q) => at(q))).toEqual([true, true, true]);
    const { feed } = ready(); feed(body(), 20); const bow = body({ squat: 0.6 }); for (const i of [23, 24]) bow[i] = body()[i]; expect(feed(bow, 6).low).toBe(false); // 허리만 숙임
    const u = ready({ upperOnly: true }); u.feed(body({ upperOnly: true }), 20); expect(u.feed(body({ upperOnly: true, squat: 0.7 }), 8).low).toBe(true);
  });
  it('앉아 본 깊이로 개인별 앉기 기준을 잡는다', () => {
    const fit = (squat: number, frames = 15) => { const r = ready(); r.feed(body(), 20); r.feed(body({ squat }), frames); r.m.fitSquat(); r.feed(body(), 15); return { ...r, p: r.m.fitSquat() }; };
    const low = (r: ReturnType<typeof fit>, squat: number) => { const v = r.feed(body({ squat }), 8).low; r.feed(body(), 20); return v; };
    const shallow = fit(0.52); expect(shallow.p).toBe(1); expect(shallow.m.need.low).toBeLessThan(T.low);
    expect(low(shallow, 0.44)).toBe(true); expect(low(ready() as ReturnType<typeof fit>, 0.44)).toBe(false); // 기본 기준이라면 실패할 깊이
    const deep = fit(1); expect(deep.m.need).toEqual({ low: T.low, hip: T.lowHip }); // 깊이 앉는 사람도 더 엄격해지지 않는다
    for (const r of [shallow, deep]) for (const q of [0, 0.25, 0.38]) expect(low(r, q), String(q)).toBe(false); // 서 있거나 무릎만 굽히면 여전히 실패
    expect(fit(0.38).p).toBeLessThan(1); expect(fit(0.7, 3).p).toBeLessThan(1); // 덜 앉았거나 스치기만 함
  });
  it('앉아 보기를 건너뛰면 기본 기준을 쓰고, 허리만 숙인 것은 앉기로 세지 않는다', () => {
    const a = ready(); a.feed(body(), 20); expect(a.m.fitSquat(true)).toBe(1); expect(a.m.need).toEqual({ low: T.low, hip: T.lowHip });
    const b = ready(), bow = body({ squat: 0.6 }); for (const i of [23, 24]) bow[i] = body()[i];
    b.feed(body(), 20); b.feed(bow, 15); b.feed(body(), 15); expect(b.m.fitSquat()).toBeLessThan(0.2);
    b.feed(body({ squat: 0.55 }), 15); b.feed(body(), 15); expect(b.m.fitSquat()).toBe(1); expect(b.m.need.low).toBeGreaterThanOrEqual(FIT.minLow);
  });
  it('공중 상태가 계속 이어지지 않는다', () => { const { feed } = ready(); expect(feed(body({ dy: 0.5 }), 45).airborne).toBe(false); });
  it('앉았다 일어나는 것은 점프가 아니다', () => { const { m, feed } = ready(); feed(body({ squat: 0.7 }), 60); feed(body(), 30); expect(m.state.jumps).toBe(0); });
  it('깊이 앉았다가 바로 뛰어오르는 점프는 인정한다', () => { const { m, feed } = ready(); feed(body({ squat: 0.5 }), 8); feed(body({ squat: 0.1 }), 2); feed(body({ dy: 0.45 }), 7); expect(m.state.jumps).toBe(1); });
  it('뛰는 도중의 진짜 점프는 인정한다', () => {
    const { m, feed } = ready();
    for (let i = 0; i < 90; i++) { const k = Math.sin(i * 0.33); feed(shiftFeet(body({ dy: Math.abs(k) * 0.12, knee: k * 0.4 }), Math.abs(k) * 0.12), 1); }
    feed(body({ dy: 0.45 }), 7); expect(m.state.jumps).toBe(1);
  });
  it('기준은 카메라 가운데이고, 치우쳐 서면 준비가 끝나지 않는다', () => {
    const m = new MotionTracker(); let p = 0;
    for (let t = 0; t < 4000; t += 33) p = Math.max(p, m.calibrate(body({ dx: 0.8 }), A, t));
    expect(p).toBeLessThan(1); expect(m.base).toBeNull();
    const r = ready({ dx: 0.2 }); expect(Math.abs(r.feed(body(), 10).offset)).toBeLessThan(0.02);
  });
});
/** 뛸 때 몸은 오르내려도 디딘 발은 바닥에 있도록 발목을 되돌립니다. */
function shiftFeet(p: Pt[], dy: number) { for (const i of [27, 28]) p[i].y += dy * 0.2; return p; }

describe('펀치', () => {
  /** 팔 모양(m): 늘어뜨림, 가드(굽혀서 가슴 앞), 앞으로 쭉, 옆으로 쭉 */
  const ARM = { down: [[0.05, 0.27, 0], [0.06, 0.52, 0.01]], guard: [[0.08, 0.24, 0.05], [0.02, 0.05, 0.2]], out: [[0, 0.02, 0.27], [0, 0.03, 0.52]], side: [[0.27, 0, 0], [0.52, 0, 0]], run: [[0.05, 0.25, 0.08], [0.03, 0.12, 0.28]] };
  const world = (r: keyof typeof ARM, l: keyof typeof ARM): Pt[] => { const p: Pt[] = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: 1 })); for (const [k, S, E, W, a] of [[-1, 12, 14, 16, r], [1, 11, 13, 15, l]] as const) { p[S] = { x: k * 0.17, y: -0.45, z: 0 }; ARM[a].forEach(([x, y, z], i) => (p[i ? W : E] = { x: k * (0.17 + x), y: -0.45 + y, z: -z })); } return p; };
  const go = (seq: [keyof typeof ARM, keyof typeof ARM, number][], times = 1) => { const { m } = ready(); let t = 9000; for (let k = 0; k < times; k++) for (const [r, l, n] of seq) for (let i = 0; i < n; i++) m.update(body(), world(r, l), A, (t += 33)); return m.state.punches; };
  it('굽혔다가 뻗어도, 늘어뜨렸다가 바로 뻗어도 한 번으로 센다', () => { expect(go([['guard', 'guard', 15], ['out', 'guard', 20]])).toBe(1); expect(go([['down', 'down', 15], ['out', 'down', 20]])).toBe(1); });
  it('양팔을 번갈아 빠르게 뻗으면 모두 센다 (1초에 세 번)', () => { expect(go([['out', 'guard', 10], ['guard', 'out', 10]], 6)).toBe(11); }); // 맨 처음은 이미 뻗은 채로 시작해 세지 않음
  it('팔을 옆으로 벌리거나 팔을 흔들며 뛰는 것은 펀치가 아니다', () => { expect(go([['down', 'down', 15], ['side', 'side', 15]])).toBe(0); expect(go([['run', 'down', 6], ['down', 'run', 6]], 8)).toBe(0); });
});

describe('앉아서, 조용히', () => {
  /** 의자에 앉은 사람. 팔은 [오른손, 왼손] 의 자리(코 기준, 몸통 길이. x 는 바깥쪽 +, y 는 위 +) */
  const sit = (o: { lean?: number; bow?: number; hands?: [[number, number], [number, number]] } = {}): Pt[] => {
    const p = body({ upperOnly: true }), T = 0.2; for (let i = 0; i < 17; i++) { p[i].x -= ((o.lean ?? 0) * T) / A; p[i].y += (o.bow ?? 0) * T * (i < 11 ? 1 : 0.6); }
    if (o.hands) o.hands.forEach(([x, y], k) => { const s = k ? -1 : 1, W = k ? 15 : 16, E = k ? 13 : 14, S = k ? 11 : 12; p[W] = { x: p[0].x - (s * x * T) / A, y: p[0].y - y * T, z: 0, visibility: 1 }; p[E] = { x: (p[S].x + p[W].x) / 2, y: (p[S].y + p[W].y) / 2, z: 0, visibility: 1 }; });
    return p;
  };
  const start = (style: 'chair' | 'quiet', first = sit()) => { const m = new MotionTracker(); m.style = style; m.resetCalibration(); let t = 0; while (!m.base && t < 5000) m.calibrate(first, A, (t += 33)); const feed = (b: Pt[], n: number) => { for (let i = 0; i < n; i++) m.update(b, null, A, (t += 33)); return m.state; }; feed(first, 15); return { m, feed }; };
  const UP: [[number, number], [number, number]] = [[0.4, 0.9], [0.4, 0.9]], HEAD: typeof UP = [[0.2, 0.15], [0.2, 0.15]], ARM: typeof UP = [[1.4, -0.75], [0.45, -1.7]];
  it('만세는 점프처럼 한 번만 세고, 내렸다가 다시 들어야 또 센다', () => {
    for (const s of ['chair', 'quiet'] as const) { const b = s === 'quiet' ? body() : sit(), { m, feed } = start(s, b), up = [...b]; sit({ hands: UP }).forEach((q, i) => { if (i > 12 && i < 17) up[i] = q; }); expect(feed(up, 5).airborne, s).toBe(true); expect(feed(up, 60).airborne).toBe(false); expect(m.state.jumps).toBe(1); feed(b, 10); feed(up, 5); expect(m.state.jumps).toBe(2); }
  });
  it('팔을 비스듬히 벌려 든 만세도 세고, 머리를 감싼 손은 만세로 세지 않는다', () => {
    for (const h of [0.3, 0.45]) { const { feed } = start('chair'); expect(feed(sit({ hands: [[0.9, h], [0.9, h]] }), 5).airborne, String(h)).toBe(true); }
    const { m, feed } = start('chair'); feed(sit({ hands: [[0.3, 0.35], [0.3, 0.35]] }), 20); expect(m.state).toMatchObject({ jumps: 0, low: true });
  });
  it('조용히 할 때는 진짜 점프를 세지 않고, 앉기는 그대로 읽는다', () => { const { m, feed } = start('quiet', body()); feed(body({ dy: 0.5 }), 10); expect(m.state).toMatchObject({ jumps: 0, airborne: false }); feed(body(), 20); expect(feed(body({ squat: 0.7 }), 8).low).toBe(true); });
  it('숙이거나 머리를 감싸면 앉기, 기울이거나 한 팔을 뻗으면 옆으로', () => {
    const { m, feed } = start('chair'), rest = () => feed(sit(), 15);
    expect(feed(sit({ bow: 0.45 }), 8)).toMatchObject({ low: true, lane: 0 }); expect(rest().low).toBe(false);
    expect(feed(sit({ hands: HEAD }), 10).low).toBe(true); expect(rest().low).toBe(false);
    for (const k of [1, -1]) { expect(feed(sit({ lean: 0.35 * k }), 8)).toMatchObject({ lane: k, low: false }); expect(rest().lane).toBe(0); }
    expect(feed(sit({ hands: ARM }), 8).lane).toBe(1); rest(); expect(feed(sit({ hands: [ARM[1], ARM[0]] }), 8).lane).toBe(-1); rest();
    expect(feed(sit({ bow: 0.12, lean: 0.08 }), 20)).toMatchObject({ low: false, lane: 0, airborne: false }); expect(m.state.jumps).toBe(0);
  });
  it('조금밖에 못 숙이는 사람은 그 깊이에 맞추고, 모양 벽 앞에서는 팔 동작을 다르게 읽지 않는다', () => {
    const a = start('chair'); a.feed(sit({ bow: 0.3 }), 12); a.feed(sit(), 10); expect(a.m.fitSquat()).toBeLessThan(1); a.m.fitSquat(true); expect(a.feed(sit({ bow: 0.22 }), 8).low).toBe(true);
    const b = start('chair'); b.feed(sit({ hands: HEAD }), 10); b.m.fitSquat(); b.feed(sit(), 8); expect(b.m.fitSquat()).toBe(1);
    b.m.free = false; expect(b.feed(sit({ hands: UP }), 10).airborne).toBe(false); b.feed(sit(), 8); expect(b.feed(sit({ hands: ARM }), 10).lane).toBe(0);
  });
});
