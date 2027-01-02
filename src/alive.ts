/** 카메라 화면이 얼어붙었는지와, 놀이 중에 컴퓨터 화면이 꺼지지 않게 하는 일을 맡습니다. */

/** 새 화면이 이만큼(ms) 안 들어오면 얼어붙은 것으로 봅니다. 켠 직후에는 느린 웹캠을 더 기다립니다. */
export const STUCK = 3000, WARMUP = 10000;
/** 창을 가리거나 컴퓨터가 바빠서 이만큼(ms) 못 본 동안은 셈에 넣지 않습니다. */
const BLINK = 1500;

type Film = Pick<HTMLVideoElement, 'currentTime'> & { requestVideoFrameCallback?: (f: () => void) => number };
/** 카메라 연결은 살아 있는데 화면만 멈춘 것을 알아챕니다. */
export class Flow {
  private frames = 0; private mark = -1; private from = 0; private last = -1e9; private limit = WARMUP;
  constructor(private video: Film) { const tick = () => { this.frames++; video.requestVideoFrameCallback!(tick); }; video.requestVideoFrameCallback?.(tick); }
  /** 카메라를 새로 켤 때 */
  reset() { this.limit = WARMUP; this.last = -1e9; }
  /** 카메라를 쓰는 동안 매 화면마다 부릅니다. */
  stuck(now: number): boolean {
    const mark = this.frames || this.video.currentTime; // 화면이 들어온 수를 못 세는 브라우저에서는 영상의 시각을 봅니다.
    if (now - this.last > BLINK) { this.from = now; this.mark = mark; }
    this.last = now;
    if (mark !== this.mark) { this.mark = mark; this.from = now; this.limit = STUCK; }
    return now - this.from > this.limit;
  }
}

type Doc = Pick<Document, 'visibilityState' | 'addEventListener'>;
/** 몸으로만 하는 동안에는 키보드와 마우스를 쓰지 않아 화면이 꺼질 수 있습니다. 그동안만 켜 두게 부탁합니다. 안 되는 브라우저에서는 아무 일도 하지 않습니다. */
export class Awake {
  private want = false; private lock: WakeLockSentinel | null = null; private busy = false;
  constructor(private nav: { wakeLock?: Pick<WakeLock, 'request'> } = navigator, private doc: Doc = document) { doc.addEventListener('visibilitychange', () => void this.sync()); } // 창을 가리면 저절로 풀려서, 돌아오면 다시 부탁합니다.
  /** 매 화면마다 불러도 됩니다. */
  set(on: boolean) { if (on === this.want) return; this.want = on; void this.sync(); }
  get held() { return !!this.lock; }
  private async sync() {
    if (this.busy) return; this.busy = true; const want = this.want;
    try {
      if (want && !this.lock && this.doc.visibilityState === 'visible') { const l = await this.nav.wakeLock?.request('screen'); if (l) { this.lock = l; l.addEventListener('release', () => { if (this.lock === l) this.lock = null; }); } }
      else if (!want && this.lock) { const l = this.lock; this.lock = null; await l.release(); }
    } catch { /* 배터리가 적거나 브라우저가 막으면 그냥 둡니다. */ }
    this.busy = false; if (want !== this.want) void this.sync();
  }
}
