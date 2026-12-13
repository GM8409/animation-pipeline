// B8k · 编辑态的点命中：屏幕 8px 内取最近的点；拖动只改被选中的那个
import { describe, expect, it } from 'vitest';
import { hitEdge, hitFace, hitPoint, movedPoint } from '../../host/paint/canvas/paint-points.ts';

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

describe('hitEdge', () => {
  const points = [[0, 0], [20, 0], [20, 20], [0, 20]] as const;
  const edges = [[0, 1], [1, 2], [2, 3], [3, 0]] as const;

  it('取容差内最近的边，落点是线段上的投影', () => {
    const hit = hitEdge(points, edges, { x: 10, y: 2 }, 4);
    expect(hit).toMatchObject({ a: 0, b: 1 });
    expect(hit?.point[0]).toBeCloseTo(10, 6);
    expect(hit?.point[1]).toBeCloseTo(0, 6);
  });

  it('都不在容差内 = null；端点附近取投影到端点', () => {
    expect(hitEdge(points, edges, { x: 10, y: 10 }, 3)).toBeNull();
    const hit = hitEdge(points, edges, { x: -1, y: 0 }, 4);
    expect(hit?.point).toEqual([0, 0]);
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

describe('hitFace', () => {
  const points: [number, number][] = [[0, 0], [20, 0], [20, 20], [0, 20], [5, 5], [15, 5], [15, 15], [5, 15]];

  it('面内命中；面外 = -1', () => {
    expect(hitFace(points, [{ loop: [0, 1, 2, 3] }], { x: 10, y: 10 })).toBe(0);
    expect(hitFace(points, [{ loop: [0, 1, 2, 3] }], { x: 30, y: 10 })).toBe(-1);
  });

  it('洞用 even-odd 翻回去：洞里不算命中，洞外仍算', () => {
    const faces = [{ loop: [0, 1, 2, 3], holes: [[4, 5, 6, 7]] }];
    expect(hitFace(points, faces, { x: 10, y: 10 })).toBe(-1);
    expect(hitFace(points, faces, { x: 2, y: 2 })).toBe(0);
  });
});
