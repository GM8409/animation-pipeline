import { describe, expect, it } from 'vitest';
import type { Raster } from '../../contract/types.ts';
import { CoreTextSchema } from '../../contract/schema/clip-core.ts';
import { drawFormula, layoutFormula } from '../../runtime/math-tex.ts';
import { FORMULA_FONT_STACK, layoutCoreText, textFontOf } from '../../runtime/text-box.ts';

const measure = (text: string, fontSize: number): number => Array.from(text).length * fontSize * 0.55;

const baseOptions = {
  fontSize: 48,
  lineHeight: 1.2,
  width: 900,
  minHeight: 0,
  align: 'center' as const,
  vertical: 'middle' as const,
  bold: false,
  fontStack: FORMULA_FONT_STACK,
  textStack: '"Noto Sans SC", sans-serif',
  measure,
};

function recorder() {
  const texts: { text: string; x: number; y: number; font: string }[] = [];
  const paths: string[] = [];
  const raster = {
    save: () => undefined,
    restore: () => undefined,
    translate: () => undefined,
    rotate: () => undefined,
    scale: () => undefined,
    alpha: () => undefined,
    rect: () => undefined,
    path: (d: string) => { paths.push(d); },
    text: (text: string, x: number, y: number, opts: { font: string }) => { texts.push({ text, x, y, font: opts.font }); },
  } as unknown as Raster;
  return { raster, texts, paths };
}

describe('math-tex 公式排版与渲染', () => {
  it('基本公式 f(n)=g(n)+h(n) 排成一行并产出文字与基线', () => {
    const layout = layoutFormula('f(n)=g(n)+h(n)', baseOptions);
    expect(layout.lines).toHaveLength(1);
    expect(layout.height).toBeGreaterThan(0);
    expect(layout.lines[0]!.box.width).toBeGreaterThan(0);
    expect(layout.lines[0]!.box.ascent).toBeGreaterThan(0);
    const rec = recorder();
    drawFormula(rec.raster, layout, 0, 0, '#ffffff');
    const joined = rec.texts.map((t) => t.text).join('');
    expect(joined).toContain('f');
    expect(joined).toContain('=');
    expect(joined).toContain('+');
    expect(rec.texts.some((t) => t.font.includes('italic'))).toBe(true);
  });

  it('分数有分数线路径，且高度大于单行普通符号', () => {
    const plain = layoutFormula('x', baseOptions);
    const frac = layoutFormula('\\frac{a+b}{c}', baseOptions);
    expect(frac.height).toBeGreaterThan(plain.height);
    const rec = recorder();
    drawFormula(rec.raster, frac, 0, 0, '#ffffff');
    expect(rec.paths.length).toBeGreaterThan(0);
    const joined = rec.texts.map((t) => t.text).join('');
    expect(joined).toContain('a');
    expect(joined).toContain('b');
    expect(joined).toContain('c');
  });

  it('上下标、希腊字母、不等号与文本命令都能画', () => {
    const layout = layoutFormula('\\sigma_i(t)\\neq\\sigma_j(t),\\ \\text{free}', baseOptions);
    const rec = recorder();
    drawFormula(rec.raster, layout, 0, 0, '#ffffff');
    const joined = rec.texts.map((t) => t.text).join('');
    expect(joined).toContain('σ');
    expect(joined).toContain('≠');
    expect(joined).toContain('free');
    expect(rec.texts.filter((t) => t.text === 'i' || t.text === 'j').length).toBeGreaterThanOrEqual(2);
  });

  it('根号、求和/极限与黑体字母不抛错并能画出路径', () => {
    const layout = layoutFormula('\\min_{\\sigma_1,\\dots,\\sigma_N} J_N,\\quad \\sqrt{x^2+y^2},\\quad \\mathbb{E}', baseOptions);
    expect(layout.height).toBeGreaterThan(baseOptions.fontSize * 1.2);
    const rec = recorder();
    drawFormula(rec.raster, layout, 0, 0, '#ffffff');
    expect(rec.paths.length).toBeGreaterThan(0);
    const joined = rec.texts.map((t) => t.text).join('');
    expect(joined).toContain('min');
    expect(joined).toContain('𝔼');
  });

  it('多行公式按 \\\\ 切行并自动撑高；未知命令降级成文字不抛错', () => {
    const single = layoutFormula('a=1', baseOptions);
    const multi = layoutFormula('a=1 \\\\ b=2', baseOptions);
    expect(multi.lines).toHaveLength(2);
    expect(multi.height).toBeGreaterThan(single.height);
    const fallback = layoutFormula('\\unknowncmd{x}', baseOptions);
    const rec = recorder();
    drawFormula(rec.raster, fallback, 0, 0, '#ffffff');
    expect(rec.texts.map((t) => t.text).join('')).toContain('unknowncmd');
  });

  it('居中对齐让左右两侧留白相等；minHeight 更大时公式垂直居中', () => {
    const layout = layoutFormula('x', { ...baseOptions, width: 1000, minHeight: 300 });
    expect(layout.height).toBe(300);
    const line = layout.lines[0]!;
    expect(line.x).toBeCloseTo((1000 - line.box.width) / 2, 6);
    expect(line.baseline).toBeGreaterThan(150);
  });
});

describe('CoreText 字体与公式模式', () => {
  it('fontFamily 影响 canvas font；formula 模式由 layoutCoreText 自动拉高', () => {
    const text = CoreTextSchema.parse({
      content: '\\frac{1}{x}',
      fontSize: 40,
      color: '#ffffff',
      weight: 'normal',
      lineHeight: 1.2,
      align: 'center',
      vertical: 'middle',
      width: 300,
      minHeight: 20,
      fontFamily: 'serif',
      formula: true,
    });
    expect(textFontOf(text)).toContain('"Noto Serif SC"');
    const geo = layoutCoreText(text);
    expect(geo.formula).toBeDefined();
    expect(geo.height).toBeGreaterThan(20);
    expect(geo.box.w).toBe(300);
  });

  it('非法字体族被 schema 拒绝，缺省字段保持兼容', () => {
    const base = {
      content: 'hello', fontSize: 24, color: '#ffffff', weight: 'normal', lineHeight: 1.2,
      align: 'left', vertical: 'top', width: 200, minHeight: 40,
    };
    expect(CoreTextSchema.safeParse(base).success).toBe(true);
    expect(CoreTextSchema.safeParse({ ...base, fontFamily: 'comic' }).success).toBe(false);
    expect(textFontOf(CoreTextSchema.parse(base))).toContain('"Noto Sans SC"');
  });
});