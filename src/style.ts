/** 움직임 방식마다 다른 말과 그림. 온몸으로(full), 점프 없이 조용히(quiet), 의자에 앉아서(chair) */
import type { Action, Drill } from './course';
import type { Style } from './motion';

export const STYLE_IDS: Style[] = ['full', 'quiet', 'chair'];
export const STYLES: Record<Style, { label: string; /** 시작하기 전에 알려 주는 말 */ guide: string }> = {
  full: { label: '온몸으로', guide: '' },
  quiet: { label: '점프 없이 조용히', guide: '점프 대신 두 팔을 번쩍 들고, 뛰는 길에서는 살살 걸어요.' },
  chair: { label: '의자에 앉아서', guide: '점프 대신 두 팔을 번쩍 들고, 앉는 대신 몸을 숙이거나 두 손으로 머리를 감싸요. 옆으로 갈 때는 몸을 기울이거나 한 팔을 옆으로 뻗고, 뛰는 길에서는 팔을 번갈아 흔들어요.' },
};
export const isStyle = (v: unknown): v is Style => STYLE_IDS.includes(v as Style);
type Words<K extends string> = Partial<Record<Style, Partial<Record<K, string>>>>;
/** 방식에 맞는 말이 있으면 그 말, 없으면 온몸으로 할 때의 말 */
const say = <K extends string>(w: Words<K>) => (s: Style, k: K, full: string) => w[s]?.[k] ?? full;
/** 장애물 앞에서 크게 보여 주는 말 */
export const cue = say<Action>({ quiet: { jump: '만세!', run: '살살 걸어!' }, chair: { jump: '만세!', duck: '숙여!', run: '팔 흔들어!' } });
/** 동작 이름 */
export const move = say<Action>({ quiet: { jump: '만세', run: '살살 걷기' }, chair: { jump: '만세', duck: '숙이기', run: '팔 흔들기', left: '왼쪽으로 기울이기', right: '오른쪽으로 기울이기' } });
/** 놓친 까닭 */
export const miss = say<'jump' | 'duck' | 'run' | 'side' | 'rose'>({ quiet: { jump: '두 팔을 더 높이!', run: '조금만 더 빨리!' }, chair: { jump: '두 팔을 더 높이!', duck: '더 숙여요!', run: '팔을 더 빨리!', side: '더 기울여요!', rose: '끝까지 숙여요!' } });
export const drillName = say<Drill>({ quiet: { jump: '만세', run: '살살 걷기' }, chair: { jump: '만세', duck: '숙이기', side: '옆으로 기울이기', run: '팔 흔들기' } });
export const drillTip = say<Drill>({
  quiet: { jump: '장애물이 앞에 왔을 때 두 팔을 번쩍 들어요', run: '화살표 길이 끝나기 전에 여섯 걸음을 살살 걸어요' },
  chair: { jump: '장애물이 앞에 왔을 때 두 팔을 번쩍 들어요', duck: '지나갈 때까지 몸을 숙이거나 두 손으로 머리를 감싸고 있어요', side: '화살표 쪽으로 몸을 기울이거나 한 팔을 옆으로 쭉 뻗어요', run: '화살표 길이 끝나기 전에 팔을 번갈아 여덟 번 흔들어요', moving: '벽이 멈출 때까지 기다렸다가 화살표 쪽으로 몸을 기울이거나 한 팔을 뻗어요' },
});
