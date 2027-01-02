/** 화면이 끊기면 그림 품질을 낮춥니다. 0이 가장 좋습니다. */
export interface Look { /** 화면 한 칸을 몇 점으로 그리는지의 위쪽 한계 */ ratio: number; /** 그림자 그림의 크기. 0이면 그림자 없음 */ shadow: number }
export const LOOKS: Look[] = [{ ratio: 1.75, shadow: 2048 }, { ratio: 1.25, shadow: 1024 }, { ratio: 1, shadow: 1024 }, { ratio: 0.75, shadow: 0 }];

const SLOW = 45, SMOOTH = 56, SPAN = 2, CALM = 30;

/** 날아다니는 동안 화면 간격을 재어 알맞은 품질을 고릅니다. */
export class Quality {
  /** 낮춰도 빨라지지 않아서 이번에는 더 바꾸지 않습니다. */
  settled = false;
  private n = 0; private t = 0; private rest = 1; private slow = 0; private calm = 0; private before = 0; /** 낮추기 시작한 품질. 낮추는 중이 아니면 -1 */ private from = -1; private raised = false;
  constructor(public level = 0) { this.level = Number.isInteger(level) && level >= 0 && level < LOOKS.length ? level : 0; }

  /** 화면 하나를 그릴 때마다 지난 시간(초)을 넣습니다. 품질이 바뀌면 true */
  tick(dt: number): boolean {
    if (this.settled || dt > 0.5) return false; // 다른 창을 보고 온 경우
    if (this.rest > 0) { this.rest -= dt; return false; } // 출발 직후와 품질을 바꾼 직후는 재지 않습니다.
    this.n++; this.t += dt; if (this.t < SPAN) return false;
    const fps = this.n / this.t; this.n = this.t = 0;
    if (fps < SLOW) {
      this.calm = 0;
      if (this.from < 0) { if (++this.slow < 2 || this.level === LOOKS.length - 1) return false; this.from = this.level; this.before = fps; return this.move(1); } // 잠깐 끊긴 것은 넘어갑니다.
      if (this.level < LOOKS.length - 1) return this.move(1);
      const back = this.from - this.level; this.from = -1; if (fps >= this.before * 1.1) return false;
      this.settled = true; return this.move(back); // 끝까지 낮춰도 그대로면 그림 때문에 느린 것이 아니므로 되돌립니다.
    }
    this.from = -1;
    this.slow = 0; this.calm = fps > SMOOTH ? this.calm + SPAN : 0;
    if (this.calm >= CALM && this.level > 0 && !this.raised) { this.raised = true; this.calm = 0; return this.move(-1); } // 한 번만 다시 올려 봅니다.
    return false;
  }
  /** 새로 출발할 때: 불러오느라 잠깐 끊기는 것은 재지 않습니다. */
  pause() { this.rest = 1; this.n = this.t = this.slow = 0; }
  private move(d: number) { this.level += d; this.rest = 0.6; this.slow = 0; return true; }
}
