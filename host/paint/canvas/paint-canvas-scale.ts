// 组缩放：8 个方柄的几何 + 一次投影比换算。预览与落盘都走 runtime 的 `scaleAll`，
// 画布不再算第二套缩放公式；与 `paint-canvas-rotate.ts` 分文件只为把导出压回 8 个以内。
import type { CanvasProto } from './paint-canvas-geom.ts';
import { editPartOf } from '../../../runtime/interpreters/fig-part.ts';
import { partFrameOf } from './paint-geom.ts';
import type { Obb, RotatePoint } from './paint-canvas-rotate.ts';

export interface ScaleEdit {
  readonly part: string;
  readonly factor: number;
  readonly origin: readonly [number, number];
}

/** 组框 8 个方柄（draw 的 `boxScaleHandleWorld`）：四角 + 四边中点。 */
const BOX_DIRS: readonly (readonly [number, number])[] = [
  [-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0],
];

export function obbScaleHandlesOf(obb: Obb): RotatePoint[] {
  const rad = (obb.rot * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return BOX_DIRS.map(([a, b]) => ({
    x: obb.cx + (cos * obb.hw * a - sin * obb.hh * b),
    y: obb.cy + (sin * obb.hw * a + cos * obb.hh * b),
  }));
}

/**
 * 拖柄的缩放比：指针在"中心 → 起手柄"这条轴上的投影比（draw 的 `scaleFactorAt`）。
 * 不用径向距离比——斜着拖时投影让框跟着手走，径向会让框"抢跑"。
 */
export function scaleFactorAt(center: RotatePoint, from: RotatePoint, to: RotatePoint): number {
  const ax = from.x - center.x;
  const ay = from.y - center.y;
  const bx = to.x - center.x;
  const by = to.y - center.y;
  const d2 = ax * ax + ay * ay;
  if (!(d2 > 1e-12)) return 1;
  return Math.max(0.02, (ax * bx + ay * by) / d2);
}

/** 一次组缩放的换算：把世界组中心落到每块自己的骨局部坐标系。 */
export function scaleEditsOf(proto: CanvasProto, ids: readonly string[], center: RotatePoint, factor: number): ScaleEdit[] {
  return ids.map((id) => {
    const frame = partFrameOf(proto, id);
    if (frame === null) throw new Error(`原型里没有部件 "${id}"`);
    const local = frame.toLocal(center);
    return { part: id, factor, origin: [local.x, local.y] as const };
  });
}

/** 拖动中的缩放预览：与落盘同一个 runtime 编辑。 */
export function scaledPreviewOf(proto: CanvasProto, edits: readonly ScaleEdit[]): CanvasProto {
  return editPartOf(proto, { k: 'scaleAll', edits });
}
