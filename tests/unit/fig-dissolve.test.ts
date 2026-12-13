// M1-03 · 融并边：两侧面沿公共边合成一个面；边界边 / 独立线按删边；洞环边只解除洞标记。
import { describe, expect, it } from 'vitest';
import type { Part } from '../../contract/schema/fig.ts';
import { dissolveEdges } from '../../runtime/interpreters/fig-dissolve.ts';
import { shapeEdges } from '../../runtime/interpreters/fig-topo.ts';

type Shape = Extract<Part['paint'], { type: 'shape' }>;

const twoQuads = (): Shape => ({
  type: 'shape',
  points: [[0, 0], [10, 0], [10, 10], [0, 10], [20, 0], [20, 10]],
  faces: [{ loop: [0, 1, 2, 3] }, { loop: [1, 4, 5, 2] }],
});

describe('dissolveEdges', () => {
  it('两面之间的公共边：合成一个 6 点环，公共边消失', () => {
    const { paint, merged, removed } = dissolveEdges(twoQuads(), [[1, 2]]);
    expect(merged).toBe(1);
    expect(removed).toBe(0);
    expect(paint.faces).toHaveLength(1);
    expect(paint.faces?.[0]?.loop).toHaveLength(6);
    expect(shapeEdges(paint).map(([a, b]) => `${a}-${b}`)).not.toContain('1-2');
  });

  it('只有一个面的边界边：按删边处理', () => {
    const { paint, removed } = dissolveEdges(twoQuads(), [[0, 1]]);
    expect(removed).toBe(1);
    expect(paint.faces).toHaveLength(1);
  });

  it('独立线：直接收掉，点留着', () => {
    const shape: Shape = { type: 'shape', points: [[0, 0], [10, 0], [10, 10], [0, 10]], faces: [{ loop: [0, 1, 2, 3] }], wires: [[0, 2]] };
    const { paint } = dissolveEdges(shape, [[0, 2]]);
    expect(paint.wires).toBeUndefined();
    expect(paint.points).toHaveLength(4);
  });

  it('没选边 / 端点相同都抛', () => {
    const shape = twoQuads();
    expect(() => dissolveEdges(shape, [])).toThrow('先选中');
    expect(() => dissolveEdges(shape, [[0, 0]])).toThrow();
  });
});
