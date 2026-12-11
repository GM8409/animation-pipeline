// B2b · 命名落点（R12）：`move i7 C4 20 -30` 里的 C4 与偏移
//
// 落点是**纯坐标常量**，不引用实例、不随实例移动。所以"换 project.slots 的坐标，
// 同一份 clip 跟着变"是成立的——每次求值都现查表，没有把解析结果写回行为。
import type { Clip } from '../contract/schema/clip.ts';
import type { Slot } from '../contract/schema/project.ts';
import { DEFAULT_SLOTS } from '../contract/schema/project.ts';
import type { MoveParams } from '../contract/schema/verbs.ts';
import { IMPLEMENTED_VERBS } from '../contract/schema/verbs.ts';

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** 工程没写 `slots` 就是那 32 个缺省落点（`DEFAULT_SLOTS`）——与 schema 的"可选"同一条口径。 */
export const slotsOf = (project: { readonly slots?: readonly Slot[] }): readonly Slot[] =>
  project.slots ?? DEFAULT_SLOTS;

export function slotAt(slots: readonly Slot[], id: string): Slot | undefined {
  return slots.find((slot) => slot.id === id);
}

/**
 * 把 `move.params.to` 解析成世界坐标。
 *
 * `{slot}` 查不到时抛错并点名 clip 里的那条 `bid`：这条报错的读者是作者，
 * 他要知道改哪个文件，而不是"某个地方 undefined"。
 */
export function resolveTo(
  params: MoveParams,
  slots: readonly Slot[],
  where: { readonly clip: string; readonly bid: string },
): Point {
  const to = params.to;
  if (to.slot !== undefined) {
    const slot = slotAt(slots, to.slot);
    if (slot === undefined) {
      throw new Error(
        `clip "${where.clip}" 的行为 "${where.bid}" 的 to 指向落点 "${to.slot}"，` +
          `但工程里没有这个落点（当前 ${slots.length} 个）`,
      );
    }
    return { x: slot.x + (to.dx ?? 0), y: slot.y + (to.dy ?? 0) };
  }
  if (to.x === undefined || to.y === undefined) {
    throw new Error(`clip "${where.clip}" 的行为 "${where.bid}" 的 to 既没有坐标也没有落点名`);
  }
  return { x: to.x, y: to.y };
}

/** 加载期：落点名必须存在。放在这里而不是 schema，因为 schema 看不到 project。 */
export function assertSlots(clip: Clip, slots: readonly Slot[]): void {
  for (const behavior of clip.behaviors) {
    if (behavior.action !== 'move') continue;
    const parsed = IMPLEMENTED_VERBS.move.safeParse(behavior.params);
    if (!parsed.success) continue; // 参数形状的问题由 assertVerbParams 报，别抢它的错
    const id = parsed.data.to.slot;
    if (id === undefined) continue;
    if (slotAt(slots, id) === undefined) {
      throw new Error(
        `clip "${clip.id}" 的行为 "${behavior.bid}" 的 to 指向落点 "${id}"，` +
          `但工程里没有这个落点（当前 ${slots.length} 个）`,
      );
    }
  }
}
