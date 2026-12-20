// 字幕的屏幕空间口径（纯函数，不碰 DOM / canvas）：
//   - 字幕是输出画幅里的 HUD 层：水平居中，底边距 = 输出高度的固定比例（安全区）；
//   - 不吃镜头平移 / 缩放，忽略实例 placement / motion 变换（由渲染层只读 state.alpha）；
//   - 视频导出保留，PPT 导出自动剔除（画面 / 缩略图 / 拍点）。
import type { ClipInstance, CoreText } from '../contract/schema/clip-core.ts';

/** 字幕底边距占输出高度的比例（1080p ≈ 76px）。 */
export const SUBTITLE_BOTTOM_GAP_RATIO = 0.07;

export const isSubtitleText = (text: CoreText | undefined): boolean => text?.subtitle === true;

export const isSubtitleInstance = (instance: ClipInstance): boolean => isSubtitleText(instance.text);

/** 字幕底边距（输出像素）。 */
export const subtitleBottomGap = (outputH: number): number => Math.round(outputH * SUBTITLE_BOTTOM_GAP_RATIO);

export interface SubtitleRect {
  /** 输出画幅坐标（左上原点）里的文字框矩形。 */
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** 字幕文字框在输出画幅里的矩形：横向居中，底边距固定安全区。 */
export const subtitleRectInOutput = (boxW: number, boxH: number, outputW: number, outputH: number): SubtitleRect => ({
  x: (outputW - boxW) / 2,
  y: outputH - subtitleBottomGap(outputH) - boxH,
  w: boxW,
  h: boxH,
});

/** 字幕文字框中心（输出画幅坐标；即 drawTextBox 的 placement 中心）。 */
export const subtitleCenterInOutput = (
  boxW: number,
  boxH: number,
  outputW: number,
  outputH: number,
): { readonly x: number; readonly y: number } => {
  const rect = subtitleRectInOutput(boxW, boxH, outputW, outputH);
  return { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
};