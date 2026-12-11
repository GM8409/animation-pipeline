// B4b · `fit(boxes, pad)`：把一堆世界盒装进一个世界矩形（arch-3 F3-3）
//
// 三条约束：
//   1. `pad` 是**世界单位**。按输出像素或比例算，同一份输入在 1600×900 与 1280×720 下
//      留白不同，等于"换输出就变构图"（todo-5 已知坑 1）。
//   2. **不保证宽高比等于输出宽高比**。等比 + letterbox 是 `layoutOf` 的活；
//      fit 只回答"世界上哪块地"，把两件事混起来就会出现"改分辨率把取景改了"。
//   3. 同一输入两次结果相等（todo-5 验收 3）：只有 min/max 与加法，没有累积顺序问题。
import type { Box } from '../contract/types.ts';
import round4 from './round.ts';

/** 空输入抛错：没有盒子就没有构图，返回单位方框会让画面"看起来能过"。 */
export function fit(boxes: readonly Box[], pad = 0): Box {
  if (boxes.length === 0) throw new Error('fit 没有输入：这一帧没有实例，也就没有构图可算');
  if (!(pad >= 0)) throw new Error(`fit 的 pad 不能为负（${pad}）：负 pad 是裁剪，不是留白`);

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const box of boxes) {
    minX = Math.min(minX, box.x);
    minY = Math.min(minY, box.y);
    maxX = Math.max(maxX, box.x + box.w);
    maxY = Math.max(maxY, box.y + box.h);
  }

  return {
    x: round4(minX - pad),
    y: round4(minY - pad),
    w: round4(maxX - minX + pad * 2),
    h: round4(maxY - minY + pad * 2),
  };
}

/** 并集：`fit(boxes, 0)` 的别名读起来更直白的地方用它（例如"世界 = 实例 ∪ 视口"）。 */
export function union(boxes: readonly Box[]): Box {
  return fit(boxes, 0);
}
