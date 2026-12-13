// 剪辑页的选中语义（2026-12-13）：一个素材 = 一个实例。
//
// 与绘画台的 `session.ts` 分开：绘画台还有三态 / 骨选中 / 组展开，剪辑页只有
// “这一部片里哪些实例被选中”。这里不 import 任何绘画状态，也不给骨留字段。
import type { Box } from '../../contract/types.ts';

export interface ClipSelection {
  /** 素材实例 id；不是部件 / 组 / 骨的 id。 */
  readonly shapes: readonly string[];
}

export const EMPTY: ClipSelection = { shapes: [] };

/** 点选；`additive`（Shift）已在集合里就移除。 */
export function select(id: string | null, prev: ClipSelection, additive = false): ClipSelection {
  if (id === null) return additive ? prev : EMPTY;
  if (!additive) return { shapes: [id] };
  const hit = prev.shapes.includes(id);
  return { shapes: hit ? prev.shapes.filter((item) => item !== id) : [...prev.shapes, id] };
}

/** 框选：盒相交就选中（半开区间，共享一条边不算框住）。 */
export function boxSelect(rect: Box, boxes: readonly { readonly id: string; readonly box: Box }[]): string[] {
  const left = Math.min(rect.x, rect.x + rect.w);
  const right = Math.max(rect.x, rect.x + rect.w);
  const top = Math.min(rect.y, rect.y + rect.h);
  const bottom = Math.max(rect.y, rect.y + rect.h);
  const out: string[] = [];
  for (const item of boxes) {
    const { box } = item;
    if (box.x < right && box.x + box.w > left && box.y < bottom && box.y + box.h > top) out.push(item.id);
  }
  return out;
}
