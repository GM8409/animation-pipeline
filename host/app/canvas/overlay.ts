// B6a · 编辑器浮层：选中框、四角手柄、框选带
//
// 只画像素，**不进 frame**：`frameAt` / `callHash` 是片子的真值，编辑器 UI 一旦混进去，
// 基线帧就会随"当时谁被选中"漂（B5 的 25 帧全绿靠的就是这条边界）。
//
// 坐标是画布像素：`screenBoxOf` 与命中用的是同一个取景数（B3 的判据），不另算一套。
import type { Box, FrameInfo, Raster } from '../../../contract/types.ts';
import type { Stage } from '../../../runtime/render.ts';
import { screenBoxOf } from '../../../runtime/render.ts';
import type { Viewport } from '../../viewport.ts';
import { applyView } from '../../viewport.ts';

const SELECT = '#79b8ff';
const HANDLE = '#ffffff';
const HOT = '#ffd166';
const BAND_FILL = 'rgba(121,184,255,0.10)';

const outline = (x: number, y: number, w: number, h: number): string =>
  `M ${x} ${y} H ${x + w} V ${y + h} H ${x} Z`;

/** 选中框 + 四角手柄。多个选中时每个都画，手柄只画 6px 方块的实心。
 *
 * `shift` 是拖动中的像素位移：框跟着指针走，但**数据没动**——松手才落命令（B6b）。
 * `viewport` 是画布缩放/平移（B7b）：浮层必须与像素走同一条变换，否则一缩放框就漂。
 */
export function drawOverlay(
  raster: Raster,
  stage: Stage,
  selected: readonly string[],
  frame: FrameInfo,
  band: Box | null,
  shift: { readonly x: number; readonly y: number } | null = null,
  viewport: Viewport | null = null,
  hot: readonly string[] = [],
): void {
  const ox = shift?.x ?? 0;
  const oy = shift?.y ?? 0;
  raster.save();
  for (const instance of frame.instances) {
    if (!selected.includes(instance.id)) continue;
    const raw = screenBoxOf(stage, frame.t, instance.box, undefined, instance.depth);
    const box = viewport === null ? raw : applyView(raw, viewport);
    const x = box.x + ox;
    const y = box.y + oy;
    raster.path(outline(x, y, box.w, box.h), { stroke: SELECT, lineWidth: 2 });
    const s = 6;
    const corners: readonly (readonly [number, number])[] = [
      [x, y],
      [x + box.w, y],
      [x, y + box.h],
      [x + box.w, y + box.h],
    ];
    for (const [hx, hy] of corners) {
      raster.rect(hx - s / 2, hy - s / 2, s, s, HANDLE);
    }
  }
  if (band !== null) {
    raster.rect(band.x, band.y, band.w, band.h, BAND_FILL);
    raster.path(outline(band.x, band.y, band.w, band.h), { stroke: SELECT, lineWidth: 1 });
  }
  // 绑定候选（B8c2，draw 的 `bindHot`）：pick 期间指针停在谁身上，就给谁描一圈暖色。
  // 只描边不画手柄——它不是"选中"，点下去才生效。
  for (const instance of hot) {
    const target = frame.instances.find((view) => view.id === instance);
    if (target === undefined) continue;
    const raw = screenBoxOf(stage, frame.t, target.box, undefined, target.depth);
    const box = viewport === null ? raw : applyView(raw, viewport);
    raster.path(outline(box.x, box.y, box.w, box.h), { stroke: HOT, lineWidth: 2 });
  }
  raster.restore();
}
