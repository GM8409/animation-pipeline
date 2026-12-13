// 画布侧的纯几何小件：命中、预览写形。抽出来只是因为 `PaintCanvas.tsx` 碰到 400 行硬线，
// 不是共享层——只有绘画台用它，剪辑台不 import 这份文件。
import type { Box } from '../../../contract/types.ts';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import { editPartOf } from '../../../runtime/interpreters/fig-part.ts';

export type CanvasProto = Extract<Prototype, { engine: 'fig' }>;

export function round1(value: number): number {
  const wrapped = ((value % 360) + 360) % 360;
  return Math.round(wrapped * 10) / 10;
}

/** 点在不在部件盒里（盒是骨解算后的世界 AABB，与 `figPartBoxes` 同一条链）。 */
export function inBox(point: { x: number; y: number }, box: Box): boolean {
  return point.x >= box.x && point.x <= box.x + box.w && point.y >= box.y && point.y <= box.y + box.h;
}

/** 离哪个角最近（`tol` 是素材局部单位）；都没碰到 = -1。 */
export function hitHandle(
  corners: readonly { readonly x: number; readonly y: number }[],
  point: { x: number; y: number },
  tol: number,
): number {
  let best = -1;
  let bestD = tol;
  corners.forEach((corner, index) => {
    const d = Math.hypot(point.x - corner.x, point.y - corner.y);
    if (d <= bestD) {
      best = index;
      bestD = d;
    }
  });
  return best;
}

/** 拖角预览：走和落盘同一个 `editPartOf`（点集会跟着盒缩放）；path 画法没有可缩的点，退回只改盒。 */
export function withBox(proto: CanvasProto, part: string, box: Box): CanvasProto {
  try {
    return editPartOf(proto, { k: 'box', part, box });
  } catch {
    return { ...proto, parts: proto.parts.map((item) => (item.id === part ? { ...item, box } : item)) };
  }
}

/** 整组盒预览：逐块 `withBox`（每块自己缩放点集），对象态拖动整组时画这一份。 */
export function withBoxes(proto: CanvasProto, boxes: readonly { readonly id: string; readonly box: Box }[]): CanvasProto {
  return boxes.reduce((out, item) => withBox(out, item.id, item.box), proto);
}

/** 平移一个盒：整组拖动只改 x / y，宽高不动。 */
export function offsetBox(box: Box, dx: number, dy: number): Box {
  return { x: box.x + dx, y: box.y + dy, w: box.w, h: box.h };
}

/** 拖点预览：与落盘同一个 `editPartOf`，把新点集先画出来；失败就保持原样。 */
export function withPoints(
  proto: CanvasProto,
  part: string,
  points: readonly (readonly [number, number])[],
): CanvasProto {
  try {
    return editPartOf(proto, { k: 'points', part, points });
  } catch {
    return proto;
  }
}
