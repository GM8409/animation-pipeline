// 改盒（M2-05 起）：把"盒变了之后部件里哪些东西要跟着走"收在一处。
// 平移 / 缩放都走这里，预览（`withBox`）与落盘（`editPartOf`）共用同一份算式。
// 各画法的 paint 重映射登记在 part-kind 注册表；这里只做公共的支点平移。
import type { Box } from '../../contract/types.ts';
import type { Part } from '../../contract/schema/fig.ts';
import { partKindOf } from './part-kind.ts';
import round4 from '../round.ts';

/**
 * 把部件 `part` 的盒换成 `box`，并按旧盒 → 新盒重映射几何 / 笔迹：
 * - 支点：平移（宽高不变）跟着搬，缩放不动（draw `instMove` / `instScale` 同口径）；
 * - 具体 paint 怎么跟着走由 `partKindOf(paint).rebox` 决定（手绘 / 几何点集 / 纹理 / 文字 / 媒体）。
 */
export function reboxPart(part: Part, box: Box): Part {
  const old = part.box;
  const sameSize = Math.abs(old.w - box.w) < 1e-6 && Math.abs(old.h - box.h) < 1e-6;
  const dx = box.x + box.w / 2 - (old.x + old.w / 2);
  const dy = box.y + box.h / 2 - (old.y + old.h / 2);
  const moved: { pivot?: [number, number] } =
    part.pivot !== undefined && sameSize ? { pivot: [round4(part.pivot[0] + dx), round4(part.pivot[1] + dy)] } : {};
  const paint = partKindOf(part.paint).rebox(part.paint, old, box);
  return { ...part, box, ...moved, paint };
}