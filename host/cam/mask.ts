// B4b · 把四块蒙版矩形画到画面（屏幕坐标，不是世界坐标）
//
// 坐标系由调用方换好再进来：`maskRects` 给的是世界矩形，"世界 → 屏幕"只有
// `toScreen` 一处。这一层只管"四次数格子"，不碰取景，也不碰 canvas。
import type { Box, Raster } from '../../contract/types.ts';

/**
 * 视口外压暗的颜色。半透明而不是纯黑：要看得见"被切掉的世界"长什么样。
 * 0.78 是量出来的：成片底色 `#0b0b0f` 在 0.72 下只暗了 8/255，截图里几乎分不出框内框外。
 */
export const MASK_COLOR = 'rgba(0, 0, 0, 0.78)';

export function paintMask(raster: Raster, rects: readonly Box[], color = MASK_COLOR): void {
  for (const rect of rects) raster.rect(rect.x, rect.y, rect.w, rect.h, color);
}
