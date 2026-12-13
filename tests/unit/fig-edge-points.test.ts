// M1-04 · 删边 + 两端点：边和端点一起硬删，不修环；含被删点的面销毁、洞解标记。
import { describe, expect, it } from 'vitest';
import type { Part } from '../../contract/schema/fig.ts';
import { deleteEdgesWithPoints } from '../../runtime/interpreters/fig-edge-points.ts';
import { shapeEdges } from '../../runtime/interpreters/fig-topo.ts';

type Shape = Extract<Part['paint'], { type: 'shape' }>;

const square = (): Shape => ({ type: 'shape', points: [[0, 0], [10, 0], [10, 10], [0, 10]], faces: [{ loop: [0, 1, 2, 3] }] });

describe('deleteEdgesWithPoints', () => {
  it('删 0-1 边：两个端点一起没，面销毁，剩下的边落成 wire', () => {
    const { paint, dropped, facesRemoved } = deleteEdgesWithPoints(square(), [[0, 1]]);
    expect(dropped).toEqual([0, 1]);
    expect(facesRemoved).toBe(1);
    expect(paint.points).toEqual([[10, 10], [0, 10]]);
    expect(paint.faces).toEqual([]);
    expect(shapeEdges(paint)).toEqual([[0, 1]]);
  });

  it('共享端点只删一次：五边形删 0-1 / 1-2 两条边，落 3 个点', () => {
    const pentagon: Shape = { type: 'shape', points: [[0, 0], [10, 0], [15, 8], [5, 14], [-5, 8]], faces: [{ loop: [0, 1, 2, 3, 4] }] };
    const { paint, dropped } = deleteEdgesWithPoints(pentagon, [[0, 1], [1, 2]]);
    expect(dropped).toEqual([0, 1, 2]);
    expect(paint.points).toEqual([[5, 14], [-5, 8]]);
  });

  it('独立线连着删：被删的面其余存活边落成 wire', () => {
    const shape: Shape = { ...square(), wires: [[0, 2]] };
    const { paint } = deleteEdgesWithPoints(shape, [[1, 2]]);
    expect(paint.points).toHaveLength(2);
    expect(paint.wires).toEqual([[1, 0]]);
  });

  it('剩余不足 2 点 / 没选边 / 端点越界都抛', () => {
    expect(() => deleteEdgesWithPoints(square(), [])).toThrow('先选中');
    expect(() => deleteEdgesWithPoints(square(), [[0, 1], [1, 2], [2, 3]])).toThrow('不足 2 个');
    expect(() => deleteEdgesWithPoints(square(), [[0, 9]])).toThrow();
  });
});
