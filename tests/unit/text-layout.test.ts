import { describe, expect, it } from 'vitest';
import { breakText, layoutText } from '../../runtime/interpreters/text-layout.ts';

const isCjk = (ch: string): boolean => {
  const code = ch.codePointAt(0) ?? 0;
  return (code >= 0x2e80 && code <= 0x9fff) || (code >= 0xf900 && code <= 0xfaff);
};

/** 测试用字宽：CJK 1em，拉丁 0.5em。布局只认这个函数，不认 DOM。 */
const measure = (text: string, fontSize: number): number =>
  Array.from(text).reduce((sum, ch) => sum + (isCjk(ch) ? fontSize : fontSize * 0.5), 0);

const box = { w: 200, h: 100 };

describe('text-layout', () => {
  it('框变窄只换行，字号不变：同一段文字的字宽仍按原字号算', () => {
    const wide = layoutText({ text: 'a 也变了', box, fontSize: 20, measure });
    const narrow = layoutText({ text: 'a 也变了', box: { w: 60, h: 100 }, fontSize: 20, measure });
    expect(wide.lines.every((line) => line.width === measure(line.text, 20))).toBe(true);
    expect(narrow.lines.every((line) => line.width === measure(line.text, 20))).toBe(true);
    expect(narrow.lines.length).toBeGreaterThan(wide.lines.length);
  });

  it('wrap:none 不换行；超宽算 overflow', () => {
    const result = layoutText({ text: '这是一整句不换行的文字', box: { w: 40, h: 100 }, fontSize: 16, measure, wrap: 'none' });
    expect(result.lines).toHaveLength(1);
    expect(result.overflow).toBe(true);
  });

  it('wrap:box 中文按字断行，每行不超过内容宽', () => {
    const result = layoutText({ text: '这是一整句需要换行的文字', box: { w: 80, h: 200 }, fontSize: 16, measure, padding: 4 });
    expect(result.lines.length).toBeGreaterThan(1);
    for (const line of result.lines) expect(line.width).toBeLessThanOrEqual(80 - 8);
  });

  it('超长英文词按码点硬切，不整行溢出', () => {
    const lines = breakText('abcdefghijklmnop', 40, 16, measure, 'box');
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) expect(measure(line, 16)).toBeLessThanOrEqual(40);
  });

  it('对齐只改 x，不改行宽', () => {
    const left = layoutText({ text: 'abc', box, fontSize: 20, measure, align: 'left', padding: 10 });
    const center = layoutText({ text: 'abc', box, fontSize: 20, measure, align: 'center', padding: 10 });
    const right = layoutText({ text: 'abc', box, fontSize: 20, measure, align: 'right', padding: 10 });
    expect(left.lines[0]?.x).toBe(10);
    expect(center.lines[0]?.x).toBeCloseTo(10 + (180 - measure('abc', 20)) / 2);
    expect(right.lines[0]?.x).toBeCloseTo(200 - 10 - measure('abc', 20));
    expect(left.lines[0]?.width).toBe(center.lines[0]?.width);
  });

  it('clip 保持 box.h；autoHeight 用内容高 + padding', () => {
    const clip = layoutText({ text: '第一行\n第二行', box, fontSize: 20, measure, lineHeight: 1.5, padding: 5, overflow: 'clip' });
    const auto = layoutText({ text: '第一行\n第二行', box, fontSize: 20, measure, lineHeight: 1.5, padding: 5, overflow: 'autoHeight' });
    expect(clip.height).toBe(100);
    expect(auto.height).toBe(2 * 30 + 10);
  });

  it('vertical=middle 把内容块垂直居中；bottom 贴底', () => {
    const middle = layoutText({ text: '一行', box: { w: 200, h: 100 }, fontSize: 20, measure, lineHeight: 1.5, vertical: 'middle' });
    const bottom = layoutText({ text: '一行', box: { w: 200, h: 100 }, fontSize: 20, measure, lineHeight: 1.5, vertical: 'bottom' });
    expect(middle.lineHeight).toBe(30);
    expect(middle.lines[0]?.y).toBe(35);
    expect(bottom.lines[0]?.y).toBe(70);
  });

  it('字号是独立输入：改字号不改 box，只改行高与字宽', () => {
    const small = layoutText({ text: 'abc\ndef', box, fontSize: 10, measure });
    const large = layoutText({ text: 'abc\ndef', box, fontSize: 20, measure });
    expect(small.lines[0]?.width).toBe(measure('abc', 10));
    expect(large.lines[0]?.width).toBe(measure('abc', 20));
    expect(large.lines[1]?.y).toBeGreaterThan(small.lines[1]?.y ?? 0);
  });
});
