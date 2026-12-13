// B0b · 文字布局：文本框是布局盒，字号是排版量
//
// 这条边界由用户定死：**拖文本框只改 box，不改 fontSize**。
// 所以这里没有 `scale` 参数，也没有“按 box 高度反推字号”；布局只回答：
//   - 换行后有哪些行、每行多宽；
//   - 内容高多少、是否溢出；
//   - 每行在 box 里的 x/y。
//
// 不碰 DOM、不碰 canvas；测量函数由调用方注入（浏览器给 ctx.measureText，
// 测试给固定表）。等宽字的 0.6em 估算留在调用方，不在这里偷偷用。

export type TextAlign = 'left' | 'center' | 'right';
export type TextVertical = 'top' | 'middle' | 'bottom';
export type TextWrap = 'none' | 'box';
export type TextOverflow = 'clip' | 'autoHeight';

export interface TextBox {
  readonly w: number;
  readonly h: number;
}

export interface TextLayoutOptions {
  readonly text: string;
  readonly box: TextBox;
  readonly fontSize: number;
  /** 返回这段文字在该字号下的宽度。 */
  readonly measure: (text: string, fontSize: number) => number;
  /** 行高倍率，默认 1.2。 */
  readonly lineHeight?: number;
  readonly align?: TextAlign;
  /** 内容块在 box 内的垂直位置；默认 top。文本框默认顶对齐，字幕常见 middle。 */
  readonly vertical?: TextVertical;
  readonly wrap?: TextWrap;
  readonly overflow?: TextOverflow;
  /** 内边距，默认 0。 */
  readonly padding?: number;
}

export interface TextLine {
  readonly text: string;
  readonly width: number;
  /** 行盒左上角，不是基线。 */
  readonly x: number;
  readonly y: number;
}

export interface TextLayout {
  readonly lines: readonly TextLine[];
  /** 布局盒的最终高度：clip 用 box.h，autoHeight 用内容高 + padding。 */
  readonly height: number;
  /** 内容实际高度（不含 padding）。 */
  readonly contentHeight: number;
  /** 实际行高（已乘字号），调用方画基线时要用它。 */
  readonly lineHeight: number;
  readonly overflow: boolean;
}

const clampPositive = (value: number, fallback: number): number =>
  Number.isFinite(value) && value > 0 ? value : fallback;

function isCjk(ch: string): boolean {
  const code = ch.codePointAt(0) ?? 0;
  return (
    (code >= 0x2e80 && code <= 0x9fff) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xff00 && code <= 0xffef)
  );
}

/**
 * 切成“不可再分的最小单位”：CJK 单字、连续非 CJK 词、空白。
 * 不追求完整 Unicode 断行；这里只保证“中文能断、英文词不随便断”。
 */
function tokensOf(text: string): string[] {
  const out: string[] = [];
  let buffer = '';
  const flush = (): void => {
    if (buffer.length > 0) {
      out.push(buffer);
      buffer = '';
    }
  };
  for (const ch of Array.from(text)) {
    if (ch === ' ' || ch === '\t') {
      flush();
      out.push(ch);
      continue;
    }
    if (isCjk(ch)) {
      flush();
      out.push(ch);
      continue;
    }
    buffer += ch;
  }
  flush();
  return out;
}

/** 一个 token 比整行还宽时，按码点硬切；否则英文长词会整行溢出。 */
function splitWideToken(
  token: string,
  maxWidth: number,
  fontSize: number,
  measure: (text: string, fontSize: number) => number,
): string[] {
  if (measure(token, fontSize) <= maxWidth) return [token];
  const chunks: string[] = [];
  let current = '';
  for (const ch of Array.from(token)) {
    const next = current + ch;
    if (current.length > 0 && measure(next, fontSize) > maxWidth) {
      chunks.push(current);
      current = ch;
    } else {
      current = next;
    }
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

function wrapParagraph(
  paragraph: string,
  maxWidth: number,
  fontSize: number,
  measure: (text: string, fontSize: number) => number,
): string[] {
  if (paragraph.length === 0) return [''];
  const tokens = tokensOf(paragraph);
  const lines: string[] = [];
  let current = '';

  const push = (): void => {
    lines.push(current.replace(/\s+$/u, ''));
    current = '';
  };

  for (const token of tokens) {
    if (token === ' ' || token === '\t') {
      if (current.length > 0) current += token;
      continue;
    }
    const pieces = splitWideToken(token, maxWidth, fontSize, measure);
    for (const piece of pieces) {
      const next = current + piece;
      if (current.length > 0 && measure(next, fontSize) > maxWidth) {
        push();
        current = piece;
      } else {
        current = next;
      }
    }
  }
  if (current.length > 0 || lines.length === 0) push();
  return lines;
}

/** 按 box 宽度换行，返回每一行的文本；不处理对齐与 y。 */
export function breakText(
  text: string,
  maxWidth: number,
  fontSize: number,
  measure: (text: string, fontSize: number) => number,
  wrap: TextWrap = 'box',
): string[] {
  const normalized = text.replace(/\r\n?/gu, '\n');
  const paragraphs = normalized.split('\n');
  const lines: string[] = [];
  for (const paragraph of paragraphs) {
    if (wrap === 'none') {
      lines.push(paragraph);
      continue;
    }
    lines.push(...wrapParagraph(paragraph, Math.max(0, maxWidth), fontSize, measure));
  }
  return lines;
}

/** 文本实例的布局：字号不会因为 box 变化而变化。 */
export function layoutText(options: TextLayoutOptions): TextLayout {
  const fontSize = clampPositive(options.fontSize, 1);
  const padding = Math.max(0, options.padding ?? 0);
  const lineHeight = Math.max(0.1, options.lineHeight ?? 1.2) * fontSize;
  const align = options.align ?? 'left';
  const vertical = options.vertical ?? 'top';
  const wrap = options.wrap ?? 'box';
  const overflowMode = options.overflow ?? 'clip';
  const maxWidth = Math.max(0, options.box.w - padding * 2);
  const texts = breakText(options.text, maxWidth, fontSize, options.measure, wrap);

  const contentHeight = texts.length * lineHeight;
  const contentWidth = Math.max(0, ...texts.map((line) => options.measure(line, fontSize)));
  const height = overflowMode === 'autoHeight'
    ? contentHeight + padding * 2
    : options.box.h;
  const overflow = contentHeight + padding * 2 > options.box.h || contentWidth > maxWidth;
  const innerHeight = Math.max(0, height - padding * 2);
  const offsetY = vertical === 'top'
    ? 0
    : vertical === 'middle'
      ? Math.max(0, (innerHeight - contentHeight) / 2)
      : Math.max(0, innerHeight - contentHeight);

  const lines: TextLine[] = texts.map((text, i) => {
    const width = options.measure(text, fontSize);
    const x = align === 'left'
      ? padding
      : align === 'right'
        ? options.box.w - padding - width
        : padding + (maxWidth - width) / 2;
    return { text, width, x, y: padding + offsetY + i * lineHeight };
  });

  return { lines, height, contentHeight, lineHeight, overflow };
}
