// LaTeX 子集公式的类型契约（纯类型；供 data / boxes / parser 共享）。
import type { Raster } from '../contract/types.ts';

export type MathMeasure = (text: string, fontSize: number) => number;

export interface MathBox {
  readonly width: number;
  readonly ascent: number;
  readonly descent: number;
  readonly draw: (raster: Raster, x: number, baseline: number, color: string) => void;
}

export interface FormulaLine {
  readonly box: MathBox;
  readonly x: number;
  /** 相对公式框左上角的基线 y。 */
  readonly baseline: number;
}

export interface FormulaLayout {
  readonly lines: readonly FormulaLine[];
  readonly height: number;
  readonly contentHeight: number;
  readonly width: number;
}

export interface FormulaLayoutOptions {
  readonly fontSize: number;
  readonly lineHeight: number;
  readonly width: number;
  readonly minHeight: number;
  readonly align: 'left' | 'center' | 'right';
  readonly vertical: 'top' | 'middle' | 'bottom';
  readonly bold: boolean;
  /** 数学变量字体栈。 */
  readonly fontStack: string;
  /** \text{} / \operatorname{} 这类直立文字用的字体栈。 */
  readonly textStack: string;
  readonly measure: MathMeasure;
}

export interface MathCtx {
  readonly fs: number;
  readonly bold: boolean;
  readonly fontStack: string;
  readonly textStack: string;
  readonly measure: MathMeasure;
}

export interface TextStyle {
  readonly upright: boolean;
  readonly bold: boolean;
  readonly blackboard: boolean;
}

export interface ParsedAtom {
  readonly box: MathBox;
  readonly next: number;
  readonly bigOp?: boolean;
}