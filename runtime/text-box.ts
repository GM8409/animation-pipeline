// 剪辑区固有文字框的排版几何（纯函数，不碰 DOM / canvas）。
//
// 口径：宽度限制换行；高度只是下限（minHeight），实际框高 = max(minHeight, 内容高)，自动包住全部文字；
// 永不裁剪文字、不按框高反推字号。框以自身中心 (0,0) 为局部原点，方便复用实例的 placement 变换。
// formula=true 时改用 LaTeX 子集公式排版（runtime/math-tex.ts），文字框仍负责定位 / 对齐 / 自动拉高。
import type { CoreText } from '../contract/schema/clip-core.ts';
import { layoutText } from './interpreters/text-layout.ts';
import type { TextLayout } from './interpreters/text-layout.ts';
import { layoutFormula } from './math-tex.ts';
import type { FormulaLayout } from './math-tex.ts';

export type TextMeasure = (line: string, fontSize: number) => number;

export const TEXT_FONT_FAMILIES = {
  sans: '"Noto Sans SC", "Source Han Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif',
  serif: '"Noto Serif SC", "Source Han Serif SC", "Songti SC", "SimSun", serif',
  kai: '"Kaiti SC", "KaiTi", "STKaiti", "FangSong", serif',
  mono: '"JetBrains Mono", "Cascadia Code", "Consolas", "Courier New", monospace',
  latin: 'Georgia, "Times New Roman", "Noto Serif", serif',
} as const;
export type FontFamilyKey = keyof typeof TEXT_FONT_FAMILIES;
export const DEFAULT_FONT_FAMILY: FontFamilyKey = 'sans';
export const FORMULA_FONT_STACK = '"Cambria Math", "STIX Two Math", "Times New Roman", "Noto Serif SC", "SimSun", serif';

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
  /** formula=true 时的已定位公式行；普通文字为 undefined。 */
  readonly formula?: FormulaLayout;
}

export function fontStackOf(family: FontFamilyKey | undefined): string {
  return TEXT_FONT_FAMILIES[family ?? DEFAULT_FONT_FAMILY] ?? TEXT_FONT_FAMILIES[DEFAULT_FONT_FAMILY];
}

/** 文字框实例使用的 canvas font 字符串（字重 + 字号 + 字体族）。 */
export function textFontOf(text: CoreText, size: number = text.fontSize): string {
  const weight = text.weight === 'bold' ? 'bold ' : '';
  return `${weight}${size}px ${fontStackOf(text.fontFamily)}`;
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
  if (text.formula === true) {
    const formula = layoutFormula(text.content, {
      fontSize: text.fontSize,
      lineHeight: text.lineHeight,
      width: text.width,
      minHeight: text.minHeight,
      align: text.align,
      vertical: text.vertical,
      bold: text.weight === 'bold',
      fontStack: FORMULA_FONT_STACK,
      textStack: fontStackOf(text.fontFamily),
      measure,
    });
    const layout: TextLayout = {
      lines: [],
      height: formula.height,
      contentHeight: formula.contentHeight,
      lineHeight: text.lineHeight * text.fontSize,
      overflow: false,
    };
    return {
      box: { x: -text.width / 2, y: -formula.height / 2, w: text.width, h: formula.height },
      layout,
      height: formula.height,
      contentHeight: formula.contentHeight,
      font: textFontOf(text),
      formula,
    };
  }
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