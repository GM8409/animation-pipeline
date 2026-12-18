// 剪辑区固有文字框的排版几何（纯函数，不碰 DOM / canvas）。
//
// 口径：宽度限制换行；高度只是下限（minHeight），实际框高 = max(minHeight, 内容高)，自动包住全部文字；
// 永不裁剪文字、不按框高反推字号。框以自身中心 (0,0) 为局部原点，方便复用实例的 placement 变换。
import type { CoreText } from '../contract/schema/clip-core.ts';
import { layoutText } from './interpreters/text-layout.ts';
import type { TextLayout } from './interpreters/text-layout.ts';

export type TextMeasure = (line: string, fontSize: number) => number;

export interface LocalBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface CoreTextLayout {
  /** 局部包围盒（以文字框中心为 0,0）：框高已经是自动拉高后的有效高度。 */
  readonly box: LocalBox;
  readonly layout: TextLayout;
  readonly height: number;
  readonly contentHeight: number;
  readonly font: string;
}

/** 文字框实例使用的 canvas font 字符串（字重 + 字号；字体族暂固定 sans-serif）。 */
export function textFontOf(text: CoreText, size: number = text.fontSize): string {
  return `${text.weight === 'bold' ? 'bold ' : ''}${size}px sans-serif`;
}

/** 无 canvas 测量时的近似宽度（宽字符 1em，其余 0.55em），只用于测试 / 降级。 */
export function estimateTextMeasure(line: string, fontSize: number): number {
  let width = 0;
  for (const ch of Array.from(line)) {
    const code = ch.codePointAt(0) ?? 0;
    const wide =
      (code >= 0x2e80 && code <= 0x9fff) ||
      (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0xff00 && code <= 0xffef) ||
      code > 0xffff;
    width += wide ? 1 : 0.55;
  }
  return width * fontSize;
}

/**
 * 排版一个文字框：
 *   - 用 minHeight 作为布局盒高；内容超出时实际高度自动变为 contentHeight；
 *   - 内容少于框高时，按 vertical 停在框内（留白可见，为背景 / 描边准备）；
 *   - 内容超出框高时，layoutText 的垂直偏移为 0，从框顶开始画，框自动长高包住内容；
 *   - 没有任何 clip / 裁切。
 */
export function layoutCoreText(text: CoreText, measure: TextMeasure = estimateTextMeasure): CoreTextLayout {
  const layout = layoutText({
    text: text.content,
    box: { w: text.width, h: text.minHeight },
    fontSize: text.fontSize,
    measure,
    lineHeight: text.lineHeight,
    align: text.align,
    vertical: text.vertical,
    wrap: 'box',
    overflow: 'clip',
  });
  const height = Math.max(text.minHeight, layout.contentHeight);
  return {
    box: { x: -text.width / 2, y: -height / 2, w: text.width, h: height },
    layout,
    height,
    contentHeight: layout.contentHeight,
    font: textFontOf(text),
  };
}