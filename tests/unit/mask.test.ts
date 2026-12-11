// B4b · 蒙版四矩形：世界 − 视口（todo-5 假设 1 的单测）
//
// 四条边界各一条：完全在内 / 压到边 / 盖满 / 完全在外。数值全用整数，算错了肉眼能看出来。
import { describe, expect, it } from 'vitest';
import { maskRects } from '../../runtime/mask.ts';

const world = { x: 0, y: 0, w: 1000, h: 800 };

describe('maskRects · 世界 − 视口 = 四块', () => {
  it('视口完全在内：上 / 下 / 左 / 右，顺序固定', () => {
    const rects = maskRects(world, { x: 400, y: 300, w: 200, h: 200 });
    expect(rects).toEqual([
      { x: 0, y: 0, w: 1000, h: 300 },
      { x: 0, y: 500, w: 1000, h: 300 },
      { x: 0, y: 300, w: 400, h: 200 },
      { x: 600, y: 300, w: 400, h: 200 },
    ]);
  });

  it('视口贴左边：左块为零宽，丢掉（三块）', () => {
    const rects = maskRects(world, { x: 0, y: 300, w: 200, h: 200 });
    expect(rects).toEqual([
      { x: 0, y: 0, w: 1000, h: 300 },
      { x: 0, y: 500, w: 1000, h: 300 },
      { x: 200, y: 300, w: 800, h: 200 },
    ]);
  });

  it('视口盖满世界：四块都为零，返回空数组（不画蒙版）', () => {
    expect(maskRects(world, { x: 0, y: 0, w: 1000, h: 800 })).toEqual([]);
  });

  it('视口完全在外：整块世界压暗，返回 [world]', () => {
    expect(maskRects(world, { x: 2000, y: 2000, w: 100, h: 100 })).toEqual([world]);
  });

  it('视口右边超出：右块丢掉，左块止于世界右边界', () => {
    const rects = maskRects(world, { x: 800, y: 300, w: 400, h: 200 });
    expect(rects).toEqual([
      { x: 0, y: 0, w: 1000, h: 300 },
      { x: 0, y: 500, w: 1000, h: 300 },
      { x: 0, y: 300, w: 800, h: 200 },
    ]);
  });

  it('世界宽高非正：抛错，不返回空数组（空数组等于"整块都不用压"，画面会全亮）', () => {
    expect(() => maskRects({ x: 0, y: 0, w: 0, h: 800 }, { x: 0, y: 0, w: 1, h: 1 })).toThrow(/宽高必须为正/);
  });
});
