// 存在（生命线）语义的公共读数：时间轴上的一块 = 实例的一段存在，而不是一次动作。
//
// 存盘形状仍然是 flat 的 `clip.behaviors`，每个实例在本段至多有一条 `appear`，
// 它从"出生行为"升级成**存在块**：
//   - `at` = 出生时刻，`dur` = 存在总时长（不是渐入时长）；
//   - `params.enter` / `params.exit` = 贴左右两端的渐入 / 渐出过渡；
//   - 其余行为（move / type / ...）都是存在区间内的动作段，必须落在 `[at, at+dur]` 内。
// 这个模块只放不依赖运行时的只读换算，runtime / host / writer 都可以引。
import type { Behavior } from './schema/behavior.ts';
import type { FadeParams } from './schema/verbs.ts';

export interface Existence {
  readonly anchor: Behavior;
  readonly start: number;
  readonly end: number;
  readonly duration: number;
  readonly enter: FadeParams | null;
  readonly exit: FadeParams | null;
}

export const isExistence = (behavior: Behavior): boolean => behavior.action === 'appear';

const isFade = (value: unknown): value is FadeParams => {
  if (value === null || typeof value !== 'object') return false;
  const rec = value as Record<string, unknown>;
  return typeof rec.dur === 'number' && Number.isFinite(rec.dur) && rec.dur > 0;
};

/** 从一条 `appear` 读存在区间。 */
export function existenceOf(anchor: Behavior): Existence {
  const raw = anchor.params as Record<string, unknown>;
  return {
    anchor,
    start: anchor.at,
    end: anchor.at + anchor.dur,
    duration: anchor.dur,
    enter: isFade(raw.enter) ? raw.enter : null,
    exit: isFade(raw.exit) ? raw.exit : null,
  };
}

/** 在一组行为里找实例的存在块（同一实例第一条 appear）。 */
export function anchorOf(behaviors: readonly Behavior[], id?: string): Behavior | undefined {
  return behaviors.find((behavior) => behavior.action === 'appear' && (id === undefined || behavior.id === id));
}

/** 实例在段内的存在区间；没有存在块（carry 进来且本段未重写 appear）返回 null。 */
export function existenceIn(behaviors: readonly Behavior[], id: string): Existence | null {
  const anchor = anchorOf(behaviors, id);
  return anchor === undefined ? null : existenceOf(anchor);
}

/** 过渡在存在区间里真正占用的时长（夹在存在总时长内）。 */
export function fadeDurOf(fade: FadeParams | null, lifeDur: number): number {
  if (fade === null) return 0;
  return Math.min(Math.max(0, fade.dur), Math.max(0, lifeDur));
}

/** 把动作块夹进存在区间：超长的截短，越界的滑到最近可容纳的位置。 */
export function clampIntoSpan(at: number, dur: number, start: number, end: number): { readonly at: number; readonly dur: number } {
  const span = Math.max(0, end - start);
  const fit = Math.min(Math.max(0, dur), span);
  const latest = end - fit;
  return { at: Math.min(Math.max(at, start), latest), dur: fit };
}