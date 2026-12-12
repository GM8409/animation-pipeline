// B8k · 编辑态的点命中：屏幕 8px 内取最近的点；拖动只改被选中的那个
import { describe, expect, it } from 'vitest';
import { hitPoint, movedPoint } from '../../host/paint/paint-points.ts';

const square = [
  { x: 0, y: 0 },
  { x: 20, y: 0 },
  { x: 20, y: 20 },
  { x: 0, y: 20 },
];

describe('hitPoint', () => {
  it('取容差内最近的一个；两个都近时取更近的', () => {
    expect(hitPoint(square, { x: 19, y: 1 }, 3)).toBe(1);
    expect(hitPoint(square, { x: 1, y: 19 }, 3)).toBe(3);
  });

  it('都不在容差内 = -1；容差边界算命中', () => {
    expect(hitPoint(square, { x: 10, y: 10 }, 3)).toBe(-1);
    expect(hitPoint(square, { x: 0, y: 3 }, 3)).toBe(0);
  });
});

describe('movedPoint', () => {
  it('只挪一个点，其余保持快照原值', () => {
    expect(movedPoint([[0, 0], [20, 0], [20, 20], [0, 20]], 1, 5, -2)).toEqual([
      [0, 0],
      [25, -2],
      [20, 20],
      [0, 20],
    ]);
  });
});
