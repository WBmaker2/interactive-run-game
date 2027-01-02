import { afterEach, describe, expect, it, vi } from 'vitest';
import { Awake, Flow, STUCK, WARMUP } from '../src/alive';
import { disk } from '../src/disk';

describe('얼어붙은 카메라', () => {
  /** 카메라 화면을 from~to 동안 한 칸씩 봅니다. 얼어붙었다고 한 첫 시각을 돌려줍니다. */
  const watch = (f: Flow, from: number, to: number, each = () => {}) => { for (let t = from; t <= to; t += 20) { each(); if (f.stuck(t)) return t; } return -1; };
  it('화면이 들어오는 동안은 괜찮고, 멈추면 잠시 뒤 알아챈다', () => {
    const v = { currentTime: 0 }, f = new Flow(v);
    expect(watch(f, 0, 20000, () => { v.currentTime += 0.02; })).toBe(-1);
    const t = watch(f, 20020, 40000); expect(t).toBeGreaterThan(20000 + STUCK); expect(t).toBeLessThan(20100 + STUCK);
  });
  it('시각은 흐르는데 새 화면이 안 들어와도 알아챈다', () => {
    let cb = () => {}; const v = { currentTime: 0, requestVideoFrameCallback: (g: () => void) => { cb = g; return 0; } }, f = new Flow(v);
    expect(watch(f, 0, 5000, () => { v.currentTime += 0.02; cb(); })).toBe(-1);
    expect(watch(f, 5020, 20000, () => { v.currentTime += 0.02; })).toBeGreaterThan(5000 + STUCK);
  });
  it('켠 직후에는 더 기다린다', () => {
    const f = new Flow({ currentTime: 0 }); expect(watch(f, 0, WARMUP - 100)).toBe(-1);
  });
  it('창을 가렸다 돌아온 시간은 세지 않는다', () => {
    const v = { currentTime: 0 }, f = new Flow(v); watch(f, 0, 1000, () => { v.currentTime += 0.02; });
    expect(watch(f, 1020, 3000)).toBe(-1); expect(f.stuck(60000)).toBe(false); expect(watch(f, 60020, 62000)).toBe(-1);
  });
});

describe('화면 켜 두기', () => {
  const make = () => {
    let seen = () => {}; const locks: { release: () => Promise<void>; drop: () => void }[] = [], doc = { visibilityState: 'visible' as DocumentVisibilityState, addEventListener: (_: string, f: () => void) => { seen = f; } };
    const request = vi.fn(async () => { let drop = () => {}; const l = { addEventListener: (_: string, f: () => void) => { drop = f; }, release: async () => { drop(); }, drop: () => drop() }; locks.push(l); return l; });
    return { doc, request, locks, seen: () => seen(), a: new Awake({ wakeLock: { request } } as never, doc as never) };
  };
  const wait = () => new Promise((r) => setTimeout(r, 0));
  it('하는 동안만 한 번 부탁하고, 끝나면 푼다', async () => {
    const m = make(); for (let i = 0; i < 5; i++) m.a.set(true); await wait(); expect(m.request).toHaveBeenCalledTimes(1); expect(m.a.held).toBe(true);
    m.a.set(false); await wait(); expect(m.a.held).toBe(false);
  });
  it('창을 가려 풀리면 돌아왔을 때 다시 부탁한다', async () => {
    const m = make(); m.a.set(true); await wait(); m.doc.visibilityState = 'hidden'; m.locks[0].drop(); m.seen(); await wait(); expect(m.a.held).toBe(false);
    m.doc.visibilityState = 'visible'; m.seen(); await wait(); expect(m.a.held).toBe(true);
  });
  it('기다리는 사이 끝나도 풀린다', async () => { const m = make(); m.a.set(true); m.a.set(false); await wait(); expect(m.a.held).toBe(false); });
  it('거절하거나 모르는 브라우저에서도 오류가 없다', async () => {
    const doc = { visibilityState: 'visible', addEventListener() {} } as never, no = new Awake({ wakeLock: { request: async () => { throw new Error('no'); } } } as never, doc), old = new Awake({}, doc);
    no.set(true); old.set(true); await wait(); expect(no.held || old.held).toBe(false);
  });
});

describe('저장하기', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('막혀 있으면 이번 창에서만 기억한다', () => {
    vi.stubGlobal('localStorage', { getItem() { throw new Error('막힘'); }, setItem() { throw new Error('막힘'); }, removeItem() { throw new Error('막힘'); } });
    expect(disk.getItem('a')).toBe(null); expect(disk.setItem('a', '1')).toBe(false); expect(disk.getItem('a')).toBe('1'); disk.removeItem('a'); expect(disk.getItem('a')).toBe(null);
  });
  it('되면 브라우저에 남긴다', () => {
    const m = new Map<string, string>(); vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) });
    expect(disk.setItem('b', '2')).toBe(true); expect(m.get('b')).toBe('2'); expect(disk.getItem('b')).toBe('2');
  });
});
