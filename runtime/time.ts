// B1b · 时间：进度与缓动（只有两个，够 B1 用）
//
// 缓动不做成表驱动的字符串插值：动画里"ease 写个错字"必须当场红，
// 所以合法性由 schema 的枚举管（contract/schema/clip-core.ts 的 CoreEaseSchema），这里只实现已声明的两个。
import type { Secs } from '../contract/types.ts';

/** 0..1 之外一律夹紧：`t` 落在区间外不是错误，是"还没开始 / 已经结束"。 */
export const clamp01 = (value: number): number => (value < 0 ? 0 : value > 1 ? 1 : value);

/** 一条行为在时刻 t 的进度（0..1）。`dur` 为 0 视为瞬间完成，不做除零。 */
export function progressOf(at: Secs, dur: Secs, t: Secs): number {
  if (dur <= 0) return t < at ? 0 : 1;
  return clamp01((t - at) / dur);
}

export const EASES = ['linear', 'inOut'] as const;
export type Ease = (typeof EASES)[number];

/** smoothstep：两端导数为 0，肉眼比线性"缓"。不引三次贝塞尔表——那要四个控制点，B3 再说。 */
const inOut = (p: number): number => p * p * (3 - 2 * p);

export function eased(ease: Ease | undefined, progress: number): number {
  const p = clamp01(progress);
  switch (ease) {
    case 'inOut':
      return inOut(p);
    case 'linear':
    case undefined:
      return p;
  }
}

/** 线性插值：`from + (to − from) · p`。`p` 已经过缓动，这里不再判。 */
export const lerp = (from: number, to: number, p: number): number => from + (to - from) * p;
