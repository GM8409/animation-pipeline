// B6a · 编辑器浮层：选中框、四角手柄、框选带
//
// 只画像素，**不进 frame**：`frameAt` / `callHash` 是片子的真值，编辑器 UI 一旦混进去，
// 基线帧就会随"当时谁被选中"漂（B5 的 25 帧全绿靠的就是这条边界）。
//
// 坐标是画布像素：`screenBoxOf` 与命中用的是同一个取景数（B3 的判据），不另算一套。
import type { Box, FrameInfo, Raster } from '../../../contract/types.ts';
import type { Stage } from '../../../runtime/render.ts';
import { screenBoxOf } from '../../../runtime/render.ts';

const SELECT = '#79b8ff';
const HANDLE = '#ffffff';
const BAND_FILL = 'rgba(121,184,255,0.10)';

const outline = (x: number, y: number, w: number, h: number): string =>
  `M ${x} ${y} H ${x + w} V ${y + h} H ${x} Z`;

/** 选中框 + 四角手柄。多个选中时每个都画，手柄只画 6px 方块的实心，不做可拖判定（B6b）。 */
export function drawOverlay(
  raster: Raster,
  stage: Stage,
  selected: readonly string[],
  frame: FrameInfo,
  band: Box | null,
): void {
  raster.save();
  for (const view of frame.instances) {
    if (!selected.includes(view.id)) continue;
    const box = screenBoxOf(stage, frame.t, view.box, undefined, view.depth);
    raster.path(outline(box.x, box.y, box.w, box.h), { stroke: SELECT, lineWidth: 2 });
    const s = 6;
    const corners: readonly (readonly [number, number])[] = [
      [box.x, box.y],
      [box.x + box.w, box.y],
      [box.x, box.y + box.h],
      [box.x + box.w, box.y + box.h],
    ];
    for (const [hx, hy] of corners) {
      raster.rect(hx - s / 2, hy - s / 2, s, s, HANDLE);
    }
  }
  if (band !== null) {
    raster.rect(band.x, band.y, band.w, band.h, BAND_FILL);
    raster.path(outline(band.x, band.y, band.w, band.h), { stroke: SELECT, lineWidth: 1 });
  }
  raster.restore();
}
