// B4b · fit(boxes, pad)：世界单位的留白（todo-5 验收 3 的单测）
//
// "稳定"这条不是比两次对象相等就完事——要证明 pad 的语义是**世界单位**：
// pad 翻倍，矩形四边各外扩一倍，而不是"按输出比例留白"。
import { describe, expect, it } from 'vitest';
import { fit, union } from '../../runtime/fit.ts';

const a = { x: 0, y: 0, w: 100, h: 50 };
const b = { x: 300, y: -100, w: 100, h: 50 };

describe('fit · 并集 + 世界单位留白', () => {
  it('两个盒子的并集，pad 为 0（y 从 −100 到 50，高 150）', () => {
    expect(fit([a, b], 0)).toEqual({ x: 0, y: -100, w: 400, h: 150 });
  });

  it('pad 按世界单位外扩：四边各加 pad', () => {
    expect(fit([a, b], 10)).toEqual({ x: -10, y: -110, w: 420, h: 170 });
  });

  it('pad 翻倍 → 宽高各多 2×pad 的差值，不是按比例', () => {
    const small = fit([a, b], 10);
    const large = fit([a, b], 20);
    expect(large.w - small.w).toBe(20);
    expect(large.h - small.h).toBe(20);
    expect(large.x).toBe(small.x - 10);
    expect(large.y).toBe(small.y - 10);
  });

  it('同一输入两次结果相等（验收 3）', () => {
    expect(fit([a, b], 7)).toEqual(fit([a, b], 7));
  });

  it('单盒 pad 0 → 就是该盒', () => {
    expect(fit([a])).toEqual(a);
  });

  it('空输入抛错：没有盒子就没有构图，返回单位框会"看起来能过"', () => {
    expect(() => fit([])).toThrow(/没有输入/);
  });

  it('负 pad 抛错：负留白是裁剪，语义不同', () => {
    expect(() => fit([a], -1)).toThrow(/不能为负/);
  });

  it('union 是 pad=0 的别名', () => {
    expect(union([a, b])).toEqual(fit([a, b], 0));
  });
});
