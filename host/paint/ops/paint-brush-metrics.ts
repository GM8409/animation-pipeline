// 手绘 / 橡皮的纯度量口径（不碰 React、不读状态）：
// 粗细按窗口高度归一（draw `#brushWidth` 口径），落笔 / 擦除时再换算成当前缩放下的素材单位。

export type EraseMode = 'off' | 'whole' | 'fine';

export const BRUSH_WIDTH_MIN = 0.002;
export const BRUSH_WIDTH_MAX = 0.08;
export const BRUSH_WIDTH_STEP = 0.002;
export const BRUSH_WIDTH_DEFAULT = 0.012;

const viewHeightPx = (): number =>
  typeof window !== 'undefined' && window.innerHeight > 0 ? window.innerHeight : 720;

/** 窗口比例粗细 → 当前画布缩放下写到 stroke.width 的素材单位。 */
export function brushWorldWidthOf(rawWidth: number, scale: number): number {
  return Math.max(1e-4, (rawWidth * viewHeightPx()) / Math.max(scale, 1e-6));
}

/** 橡皮半径（屏幕 CSS px）：同 draw `drawBrushGhost` / `eraseAt` 的 `max(5, 粗细px * 0.8 + 4)`。 */
export function eraserScreenRadiusOf(rawWidth: number): number {
  return Math.max(5, rawWidth * viewHeightPx() * 0.8 + 4);
}

/** 橡皮半径（素材单位）：光标圈按屏幕 px 画，落点换算成当前缩放下的世界半径。 */
export function eraserWorldRadiusOf(rawWidth: number, scale: number): number {
  return eraserScreenRadiusOf(rawWidth) / Math.max(scale, 1e-6);
}