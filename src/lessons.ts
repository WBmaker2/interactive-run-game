/** 처음 배우기: 기본 동작 여섯 가지를 하나씩 따라 해 보고, 바로 천천히 오는 장애물에서 써 봅니다. 화면과 무관한 순수 로직입니다. */
import { SPRINT, type Kind, type Level } from './course';
import type { MotionState, PoseName, Style } from './motion';
import { emptyRecords, type Records } from './records';

export type Lesson = 'run' | 'jump' | 'side' | 'duck' | 'punch' | 'pose';
export const LESSON_IDS: Lesson[] = ['run', 'jump', 'side', 'duck', 'punch', 'pose'];
export interface Words { /** 따라 할 말 */ how: string; /** 오래 안 될 때 덧붙이는 도움말 */ help: string; /** 장애물이 오기 전에 알려 주는 때 */ when: string }
const WORDS: Record<Lesson, Words> = {
  run: { how: '제자리에서 가볍게 뛰어요', help: '발을 조금 더 높이 들고, 발끝까지 화면에 보이게 서 보세요', when: '화살표 길이 나오면 끝날 때까지 뛰어요' },
  jump: { how: '두 발로 함께 뛰어올라요', help: '무릎을 살짝 굽혔다가 두 발을 한꺼번에 떼어 보세요', when: '허들이 발 앞에 왔을 때 뛰어요' },
  side: { how: '크게 한 걸음 옮겼다가 가운데로 돌아와요', help: '아래 거울의 점선을 몸이 넘어가도록 더 크게 옮겨 보세요', when: '벽이 오면 화살표 쪽으로 미리 옮겨요' },
  duck: { how: '엉덩이를 낮춰 끝까지 앉았다가 일어나요', help: '허리만 숙이지 말고 엉덩이까지 낮춰 보세요', when: '이빨 문을 다 지날 때까지 앉아 있어요' },
  punch: { how: '팔을 굽혔다가 앞으로 쭉 뻗어요', help: '주먹을 가슴 앞에 모았다가 어깨 높이로 빠르게 뻗어 보세요', when: '로봇이 가까이 오면 뻗고, 마지막 대장 로봇은 양팔을 번갈아 뻗어요' },
  pose: { how: '양팔을 옆으로 쭉 펴고 잠깐 멈춰요', help: '두 팔을 어깨 높이로 똑바로 펴 보세요', when: '벽에 뚫린 구멍과 같은 모양을 만들어요' },
};
const ARMS_UP = { how: '두 팔을 머리 위로 번쩍 들었다가 내려요', help: '두 손이 머리보다 훨씬 높이 올라가게 들고, 내린 다음 다시 들어 보세요', when: '허들이 앞에 왔을 때 두 팔을 번쩍 들어요' };
const OWN: Partial<Record<Style, Partial<Record<Lesson, Partial<Words>>>>> = {
  quiet: { jump: ARMS_UP, run: { how: '제자리에서 살살 걸어요', when: '화살표 길이 나오면 끝날 때까지 살살 걸어요' } },
  chair: {
    jump: ARMS_UP,
    run: { how: '양팔을 번갈아 위아래로 흔들어요', help: '한 손은 어깨까지 올리고 한 손은 무릎까지 내려 보세요', when: '화살표 길이 나오면 끝날 때까지 팔을 흔들어요' },
    side: { how: '몸을 옆으로 기울이거나 한 팔을 옆으로 뻗었다가 돌아와요', help: '반대쪽 팔은 내리고, 한 팔만 어깨 높이로 쭉 뻗어 보세요', when: '벽이 오면 화살표 쪽으로 미리 기울이거나 팔을 뻗어요' },
    duck: { how: '몸을 앞으로 숙이거나 두 손으로 머리를 감싸요', help: '숙이기 어려우면 두 손을 귀 옆에 대고 잠깐 있어 보세요', when: '이빨 문을 다 지날 때까지 숙이고 있어요' },
  },
};
export const words = (s: Style, l: Lesson): Words => ({ ...WORDS[l], ...OWN[s]?.[l] });

const easy = (kinds: Kind[], theme: number, more: Partial<Level> = {}): Level => ({ name: '처음 배우기', sub: '', kinds, fresh: kinds, sprints: [], count: kinds.length, speed: 8, every: 3.2, theme, ...more });
/** 배운 동작을 바로 써 보는 짧은 길. 펀치는 단계 끝마다 나오는 대장 로봇까지 만나 봅니다. */
export const LESSON_LEVELS: Record<Lesson, Level> = {
  run: easy(['sprint'], 0, { sprints: [0] }), jump: easy(['hurdle', 'hurdle'], 0), side: easy(['blockL', 'blockR'], 0),
  duck: easy(['face', 'face'], 1), punch: easy(['bot'], 3, { boss: 3 }), pose: easy(['pose', 'pose'], 2),
};
/** 모양 벽은 방금 배운 비행기 다음에 다른 모양을 하나 더 만납니다. 모두 팔로만 하는 모양입니다. */
export const LESSON_POSES: PoseName[] = ['T', 'Y'];

/** 동작을 몇 번 해냈는지 셉니다. 몇 번을 했든 한 번 센 것은 줄어들지 않습니다. */
export class Coach {
  n = 0; /** 해내지 못하고 흐른 시간(초). 몸이 안 보일 때는 세지 않습니다 */ stuck = 0;
  readonly goal: number;
  /** 옆으로 피하기에서 해 본 쪽 */ sides = { left: false, right: false };
  private from: { steps: number; jumps: number; punches: number }; private low = true; private held = 0; private home = true;
  constructor(readonly lesson: Lesson, style: Style, s: MotionState) {
    this.goal = { run: style === 'quiet' ? SPRINT.quiet : SPRINT.perfect, jump: 2, side: 2, duck: 2, punch: 3, pose: 1 }[lesson];
    this.from = { steps: s.steps, jumps: s.jumps, punches: s.punches };
  }
  get done() { return this.n >= this.goal && this.home; }
  /** 이번에 새로 해냈으면 true */
  update(s: MotionState, dt: number): boolean {
    if (!s.visible || this.done) return false;
    const was = this.n; let n = was;
    switch (this.lesson) {
      case 'run': n = s.steps - this.from.steps; break;
      case 'jump': n = s.jumps - this.from.jumps; break;
      case 'punch': n = s.punches - this.from.punches; break;
      case 'duck': if (s.low && !this.low) n++; this.low = s.low; break; // 시작할 때 이미 앉아 있던 것은 세지 않습니다.
      case 'side': if (s.lane < 0) this.sides.left = true; if (s.lane > 0) this.sides.right = true; n = Number(this.sides.left) + Number(this.sides.right); this.home = s.lane === 0; break;
      case 'pose': this.held = s.poses.T >= 0.6 ? this.held + dt : 0; if (this.held >= 0.7) n = 1; break;
    }
    this.n = Math.max(was, Math.min(this.goal, n)); const more = this.n > was;
    this.stuck = more ? 0 : this.stuck + dt; return more;
  }
}
/** 도움말을 보여 주는 때와, 다음으로 넘어가 주는 때(초). 카메라에서 떨어져 서 있어 단추를 누르기 어려우므로 막히지 않게 합니다. */
export const STUCK = { help: 7, pass: 30 };

/** 단계도 연습도 해 본 적이 없는지. 처음 하는 사람에게만 처음 배우기를 먼저 권합니다. */
export const novice = (r: Records, best: number) => best === 0 && !r.drills.length && JSON.stringify(r.stages) === JSON.stringify(emptyRecords().stages);
