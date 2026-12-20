// 剪辑区文字框的 LaTeX 子集公式排版（纯函数；不碰 DOM / canvas，只产出可画进 Raster 的盒子）。
//
// 目标不是完整 TeX：覆盖教学片公式常用的分数、上下标、根号、求和/极限、希腊字母与常用符号；
// 遇到不认识的命令降级成直立文字，绝不抛错。宽度测量由调用方注入，高度 / 基线由这里的盒子度量决定。
import type { Raster } from '../contract/types.ts';
import { fracBox, limitsBox, paddedBox, rowBox, scriptBox, spaceBox, sqrtBox, textAtom } from './math-tex-boxes.ts';
import { MATH_TABLES, mathFontOf } from './math-tex-data.ts';
import type { FormulaLayout, FormulaLayoutOptions, MathBox, MathCtx, ParsedAtom, TextStyle } from './math-tex-types.ts';

export { mathFontOf } from './math-tex-data.ts';
export type { FormulaLayout, FormulaLayoutOptions, MathBox, MathMeasure } from './math-tex-types.ts';

const DEFAULT_STYLE: TextStyle = { upright: false, bold: false, blackboard: false };
const { greek, symbols, relations, binary, bigOps, doubleStruck } = MATH_TABLES;

const skipSpaces = (src: string, i: number): number => {
  let at = i;
  while (at < src.length && /\s/u.test(src[at] ?? '')) at += 1;
  return at;
};

/** 读一个参数：`{...}` 整组，或者单个字符 / 单条命令；返回原始 TeX 文本与下一位置。 */
function readArgRaw(src: string, i: number): { readonly raw: string; readonly next: number } {
  const at = skipSpaces(src, i);
  if (src[at] === '{') {
    let depth = 1;
    let j = at + 1;
    while (j < src.length && depth > 0) {
      const ch = src[j]!;
      if (ch === '\\') {
        j += 2;
        continue;
      }
      if (ch === '{') depth += 1;
      else if (ch === '}') depth -= 1;
      j += 1;
    }
    return { raw: src.slice(at + 1, Math.max(at + 1, j - 1)), next: j };
  }
  if (src[at] === '\\') {
    const m = /^\\([A-Za-z]+|.)/u.exec(src.slice(at));
    if (m !== null) return { raw: m[0], next: at + m[0].length };
  }
  return { raw: src.slice(at, at + 1), next: Math.min(src.length, at + 1) };
}

function symbolAtom(symbol: string, c: MathCtx): MathBox {
  const base = textAtom(symbol, c, c.fs, false, c.fontStack);
  if (relations.has(symbol)) return paddedBox(base, c.fs * 0.16, c.fs * 0.16);
  if (binary.has(symbol)) return paddedBox(base, c.fs * 0.12, c.fs * 0.12);
  return base;
}

function plainAtom(ch: string, c: MathCtx, style: TextStyle): MathBox {
  if (ch === '-') return symbolAtom('−', c);
  if (ch === '*') return symbolAtom('·', c);
  if (ch === ',') return paddedBox(textAtom(',', c, c.fs, false, c.fontStack), 0, c.fs * 0.14);
  if (ch === ';') return paddedBox(textAtom(';', c, c.fs, false, c.fontStack), 0, c.fs * 0.18);
  if ('=+<>:|'.includes(ch)) return symbolAtom(ch, c);
  if (/^[A-Za-z]$/u.test(ch)) {
    if (style.blackboard && doubleStruck[ch] !== undefined) return textAtom(doubleStruck[ch]!, c, c.fs, false, c.fontStack);
    return textAtom(ch, c, c.fs, !style.upright, c.fontStack);
  }
  if (/^[0-9.]$/u.test(ch)) return textAtom(ch, c, c.fs, false, c.fontStack);
  return textAtom(ch, c, c.fs, false, c.textStack);
}

function parseGroup(src: string, i: number, c: MathCtx, style: TextStyle): ParsedAtom {
  const arg = readArgRaw(src, i);
  return { box: parseLine(arg.raw, c, style), next: arg.next };
}

function parseFrac(src: string, i: number, c: MathCtx, style: TextStyle): ParsedAtom {
  const num = readArgRaw(src, i);
  const den = readArgRaw(src, num.next);
  return { box: fracBox(parseLine(num.raw, c, style), parseLine(den.raw, c, style), c), next: den.next };
}

/** `\text{...}` / `\mathrm{...}` / `\mathbf{...}` / `\mathbb{...}` / `\operatorname{...}`。 */
function parseTextual(src: string, i: number, c: MathCtx, command: string, style: TextStyle): ParsedAtom {
  const arg = readArgRaw(src, i);
  if (command === 'text' || command === 'operatorname') {
    const raw = arg.raw.replace(/\\([{}%_&#$])/gu, '$1').replace(/~/gu, ' ');
    return { box: textAtom(raw, c, c.fs, false, c.textStack), next: arg.next };
  }
  if (command === 'mathbb' && arg.raw.length === 1 && doubleStruck[arg.raw] !== undefined) {
    return { box: textAtom(doubleStruck[arg.raw]!, c, c.fs, false, c.fontStack), next: arg.next };
  }
  const next: TextStyle = {
    upright: true,
    bold: style.bold || command === 'mathbf' || command === 'boldsymbol',
    blackboard: command === 'mathbb',
  };
  return { box: parseLine(arg.raw, c, next), next: arg.next };
}

function parseBigOp(command: string, c: MathCtx, next: number): ParsedAtom {
  const glyph = bigOps[command]!;
  const size = glyph.length > 1 ? c.fs : c.fs * 1.28;
  return { box: textAtom(glyph, c, size, false, c.fontStack), next, bigOp: true };
}

function parseSpacing(command: string, c: MathCtx): MathBox | null {
  const thin = command === ',' || command === ':';
  const med = command === ';' || command === '>';
  if (thin) return spaceBox(c.fs * 0.16);
  if (med) return spaceBox(c.fs * 0.26);
  if (command === '!' || command === ' ') return spaceBox(c.fs * (command === ' ' ? 0.25 : 0.06));
  if (command === 'quad') return spaceBox(c.fs);
  if (command === 'qquad') return spaceBox(c.fs * 2);
  return null;
}

function parseDelimiter(src: string, i: number, c: MathCtx): { box: MathBox; next: number } {
  let at = skipSpaces(src, i);
  if (src[at] === '.') return { box: spaceBox(0), next: at + 1 };
  let token = src[at] ?? '';
  if (token === '\\') {
    const m = /^\\([A-Za-z]+|.)/u.exec(src.slice(at));
    const name = m === null ? '' : m[1]!;
    token = symbols[name] ?? name;
    at += m === null ? 1 : m[0].length;
  } else {
    at += token.length > 0 ? 1 : 0;
  }
  return { box: textAtom(token, c, c.fs * 1.12, false, c.fontStack), next: at };
}

function parseCommand(src: string, i: number, c: MathCtx, style: TextStyle): ParsedAtom {
  const m = /^\\([A-Za-z]+|.)/u.exec(src.slice(i));
  if (m === null) return { box: spaceBox(0), next: i + 1 };
  const command = m[1]!;
  const after = i + m[0].length;
  const spacing = parseSpacing(command, c);
  if (spacing !== null) return { box: spacing, next: after };
  if (command === 'frac' || command === 'dfrac' || command === 'tfrac') return parseFrac(src, after, c, style);
  if (command === 'sqrt') {
    const arg = readArgRaw(src, after);
    return { box: sqrtBox(parseLine(arg.raw, c, style), c), next: arg.next };
  }
  if (command === 'mathit') {
    const arg = readArgRaw(src, after);
    return { box: parseLine(arg.raw, c, { upright: false, bold: style.bold, blackboard: false }), next: arg.next };
  }
  if (['text', 'mathrm', 'mathbf', 'mathbb', 'operatorname', 'boldsymbol'].includes(command)) {
    return parseTextual(src, after, c, command, style);
  }
  if (command === 'left' || command === 'right' || ['big', 'Big', 'bigg', 'Bigg'].includes(command)) {
    const d = parseDelimiter(src, after, c);
    return { box: d.box, next: d.next };
  }
  if (bigOps[command] !== undefined) return parseBigOp(command, c, after);
  const greekGlyph = greek[command];
  if (greekGlyph !== undefined) {
    const lower = command[0] === command[0]!.toLowerCase();
    return { box: textAtom(greekGlyph, c, c.fs, lower && !style.upright, c.fontStack), next: after };
  }
  const symbol = symbols[command];
  if (symbol !== undefined) return { box: symbolAtom(symbol, c), next: after };
  return { box: textAtom(command, c, c.fs, false, c.textStack), next: after };
}

function parseAtom(src: string, i: number, c: MathCtx, style: TextStyle): ParsedAtom {
  const ch = src[i]!;
  if (ch === '{') return parseGroup(src, i, c, style);
  if (ch === '\\') return parseCommand(src, i, c, style);
  if (/^[0-9.]$/u.test(ch)) {
    let j = i + 1;
    while (j < src.length && /^[0-9.]$/u.test(src[j]!)) j += 1;
    return { box: textAtom(src.slice(i, j), c, c.fs, false, c.fontStack), next: j };
  }
  return { box: plainAtom(ch, c, style), next: i + 1 };
}

function parseScripted(src: string, i: number, c: MathCtx, style: TextStyle): ParsedAtom {
  const base = parseAtom(src, i, c, style);
  let next = base.next;
  let sub: MathBox | null = null;
  let sup: MathBox | null = null;
  for (;;) {
    const at = skipSpaces(src, next);
    const marker = src[at];
    if (marker !== '_' && marker !== '^') break;
    const arg = readArgRaw(src, at + 1);
    const box = parseLine(arg.raw, c, style);
    if (marker === '_') sub = box;
    else sup = box;
    next = arg.next;
  }
  if (sub === null && sup === null) return { ...base, next };
  if (base.bigOp === true) return { box: limitsBox(base.box, sub, sup, c), next };
  return { box: scriptBox(base.box, sub, sup, c), next };
}

/** 顶层按 `\\` 或换行切公式行；大括号内部的 `\\` 不切。 */
function splitFormulaLines(tex: string): string[] {
  const normalized = tex.replace(/\r\n?/gu, '\n');
  const lines: string[] = [];
  let current = '';
  let depth = 0;
  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized[i]!;
    if (ch === '\\' && normalized[i + 1] === '\\' && depth === 0) {
      lines.push(current);
      current = '';
      i += 1;
      continue;
    }
    if (ch === '\n' && depth === 0) {
      lines.push(current);
      current = '';
      continue;
    }
    if (ch === '\\') {
      current += ch;
      if (i + 1 < normalized.length) {
        current += normalized[i + 1]!;
        i += 1;
      }
      continue;
    }
    if (ch === '{') depth += 1;
    else if (ch === '}') depth = Math.max(0, depth - 1);
    current += ch;
  }
  lines.push(current);
  return lines;
}

function parseLine(raw: string, c: MathCtx, style: TextStyle = DEFAULT_STYLE): MathBox {
  const items: MathBox[] = [];
  let i = 0;
  while (i < raw.length) {
    i = skipSpaces(raw, i);
    if (i >= raw.length) break;
    if (raw[i] === '}') {
      i += 1;
      continue;
    }
    const atom = parseScripted(raw, i, c, style);
    items.push(atom.box);
    i = Math.max(atom.next, i + 1);
  }
  return rowBox(items);
}

export function layoutFormula(tex: string, options: FormulaLayoutOptions): FormulaLayout {
  const c: MathCtx = {
    fs: options.fontSize,
    bold: options.bold,
    fontStack: options.fontStack,
    textStack: options.textStack,
    measure: options.measure,
  };
  const boxes = splitFormulaLines(tex).map((line) => parseLine(line, c));
  const gap = Math.max(0, options.lineHeight - 1) * options.fontSize * 0.7;
  const contentHeight = boxes.reduce((sum, box) => sum + box.ascent + box.descent, 0) + gap * Math.max(0, boxes.length - 1);
  const height = Math.max(options.minHeight, contentHeight);
  const offsetY = options.vertical === 'top'
    ? 0
    : options.vertical === 'middle'
      ? Math.max(0, (height - contentHeight) / 2)
      : Math.max(0, height - contentHeight);
  let y = offsetY;
  const lines = boxes.map((box) => {
    const baseline = y + box.ascent;
    const x = options.align === 'left'
      ? 0
      : options.align === 'right'
        ? options.width - box.width
        : (options.width - box.width) / 2;
    y += box.ascent + box.descent + gap;
    return { box, x, baseline };
  });
  return { lines, height, contentHeight, width: options.width };
}

export function drawFormula(raster: Raster, layout: FormulaLayout, x: number, y: number, color: string): void {
  for (const line of layout.lines) {
    line.box.draw(raster, x + line.x, y + line.baseline, color);
  }
}