// B8l · 拓扑最小闭环：边上加点 / 删点后的索引重排
//
// 对齐 draw `doc/topo.js`：点表是唯一索引空间，插点后所有面环 / 洞环 / wire 一起
// `shiftMeshRefs`；删点后按 remap 修环，破环的面把剩余边降级成 wire。
import { describe, expect, it } from 'vitest';
import type { Part } from '../../contract/schema/fig.ts';
import { addPoint, connectPoints, deleteEdges, deletePoint, insertPointOnEdge, shapeEdges, subdivideEdges } from '../../runtime/interpreters/fig-topo.ts';
import { deleteFaces } from '../../runtime/interpreters/fig-face-delete.ts';

type Shape = Extract<Part['paint'], { type: 'shape' }>;

const square = (over: Partial<Shape> = {}): Shape => ({
  type: 'shape',
  points: [[0, 0], [20, 0], [20, 20], [0, 20]],
  faces: [{ loop: [0, 1, 2, 3] }],
  ...over,
});

describe('shapeEdges', () => {
  it('面环 / 洞环 / wire 的边去重；反向同一条只算一次', () => {
    const shape = square({
      faces: [{ loop: [0, 1, 2, 3], holes: [[4, 5, 6]] }],
      points: [[0, 0], [20, 0], [20, 20], [0, 20], [5, 5], [10, 5], [10, 10]],
      wires: [[0, 1], [3, 0]],
    });
    const edges = shapeEdges(shape).map(([a, b]) => `${Math.min(a, b)}-${Math.max(a, b)}`);
    expect(edges).toContain('0-1');
    expect(edges).toContain('4-5');
    expect(edges.filter((edge) => edge === '0-1')).toHaveLength(1);
  });
});

describe('subdivideEdges', () => {
  it('方形一条边分 4 段：点表插 3 个，环变成 7 点，各段首尾相接', () => {
    const next = subdivideEdges(square(), [[0, 1]], 4);
    expect(next.points).toHaveLength(7);
    expect(next.faces?.[0]?.loop).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(next.points?.[1]).toEqual([5, 0]);
    expect(next.points?.[3]).toEqual([15, 0]);
  });

  it('共享边两个面：两条环都插同一批新点', () => {
    const next = subdivideEdges(square({ faces: [{ loop: [0, 1, 2] }, { loop: [0, 3, 1] }] }), [[0, 1]], 2);
    expect(next.points).toHaveLength(5);
    expect(next.faces?.[0]?.loop).toEqual([0, 1, 2, 3]);
    expect(next.faces?.[1]?.loop).toEqual([0, 4, 2, 1]);
  });

  it('wire 边：拆成 n 段，方向保留', () => {
    const next = subdivideEdges(square({ faces: [], wires: [[3, 0]] }), [[0, 3]], 3);
    expect(next.wires).toEqual([[5, 2], [2, 1], [1, 0]]);
  });

  it('段数越界 / 边不在拓扑里 / 端点相同就抛', () => {
    expect(() => subdivideEdges(square(), [[0, 1]], 1)).toThrow();
    expect(() => subdivideEdges(square(), [[0, 1]], 33)).toThrow();
    expect(() => subdivideEdges(square(), [[0, 2]], 4)).toThrow();
    expect(() => subdivideEdges(square(), [[0, 0]], 4)).toThrow();
  });

  it('同一次多选边：共享角的两个面都正确插点，不出重边', () => {
    const next = subdivideEdges(square(), [[0, 1], [1, 2]], 2);
    expect(shapeEdges(next)).toHaveLength(6);
    expect(next.points).toHaveLength(6);
  });
});

describe('insertPointOnEdge', () => {
  it('在 0-1 上插点：点表插入 1，环变成 0-新-旧1-2-3', () => {
    const next = insertPointOnEdge(square(), 0, 1, [10, 0]);
    expect(next.points).toEqual([[0, 0], [10, 0], [20, 0], [20, 20], [0, 20]]);
    expect(next.faces?.[0]?.loop).toEqual([0, 1, 2, 3, 4]);
  });

  it('共享边：两个面环都插同一个新索引', () => {
    const shape = square({ faces: [{ loop: [0, 1, 2] }, { loop: [0, 3, 1] }] });
    const next = insertPointOnEdge(shape, 0, 1, [10, 0]);
    expect(next.faces?.[0]?.loop).toEqual([0, 1, 2, 3]);
    expect(next.faces?.[1]?.loop).toEqual([0, 4, 2, 1]);
  });

  it('wire 边：拆成两段，方向保留', () => {
    const next = insertPointOnEdge(square({ faces: [], wires: [[0, 1]] }), 0, 1, [10, 0]);
    expect(next.wires).toEqual([[0, 1], [1, 2]]);
  });

  it('没有这条边 / 端点相同就抛，不许静默插到别处', () => {
    expect(() => insertPointOnEdge(square(), 0, 2, [10, 10])).toThrow(/没有边/);
    expect(() => insertPointOnEdge(square(), 0, 0, [10, 10])).toThrow(/端点必须不同/);
  });
});

describe('addPoint', () => {
  it('面内加点：只往点表末尾追加孤立点，面环 / wire 不动', () => {
    const next = addPoint(square(), [10, 10]);
    expect(next.points).toEqual([[0, 0], [20, 0], [20, 20], [0, 20], [10, 10]]);
    expect(next.faces).toEqual([{ loop: [0, 1, 2, 3] }]);
    expect(next.wires).toBeUndefined();
  });

  it('新点坐标四舍五入到 4 位；没有点集 / 非有限数就抛', () => {
    expect(addPoint(square(), [1.234567, 2])['points']?.at(-1)).toEqual([1.2346, 2]);
    const noPoints = { type: 'shape' as const, radius: 4 };
    expect(() => addPoint(noPoints, [0, 0])).toThrow(/没有最终点集/);
    expect(() => addPoint(square(), [Number.NaN, 0])).toThrow(/有限数/);
  });
});

describe('connectPoints', () => {
  it('两个孤立点连成 wire；已相连（面边 / wire）就抛', () => {
    const loose = addPoint(addPoint(square(), [5, 5]), [15, 5]);
    const next = connectPoints(loose, 4, 5);
    expect(next.wires).toEqual([[4, 5]]);
    expect(next.faces).toEqual([{ loop: [0, 1, 2, 3] }]);
    expect(() => connectPoints(next, 4, 5)).toThrow(/已经相连/);
    expect(() => connectPoints(next, 0, 1)).toThrow(/已经相连/);
  });

  it('点不存在 / 同一个点就抛', () => {
    expect(() => connectPoints(square(), 0, 0)).toThrow(/不同的点/);
    expect(() => connectPoints(square(), 0, 9)).toThrow(/不同的点/);
  });
});

describe('deleteFaces / deleteEdges', () => {
  it('删唯一的面：面消失，四条边保留成 wire，点不动', () => {
    const next = deleteFaces(square(), [0]);
    expect(next.faces).toEqual([]);
    expect(next.points).toHaveLength(4);
    expect(new Set((next.wires ?? []).map(([a, b]) => `${Math.min(a, b)}-${Math.max(a, b)}`))).toEqual(
      new Set(['0-1', '1-2', '2-3', '0-3']),
    );
  });

  it('删一个面时，另一个面还在用的公共边不降级 wire', () => {
    const shape = square({ faces: [{ loop: [0, 1, 2] }, { loop: [0, 3, 2] }] });
    const next = deleteFaces(shape, [0]);
    expect(next.faces).toEqual([{ loop: [0, 3, 2] }]);
    expect(next.wires).toEqual([[0, 1], [1, 2]]);
  });

  it('删外环边：引用它的面销毁，边自己消失，其余边降级 wire', () => {
    const next = deleteEdges(square(), [[0, 1]]);
    expect(next.faces).toEqual([]);
    expect(next.wires).toEqual([[1, 2], [2, 3], [3, 0]]);
  });

  it('删洞环边：面保留，洞解除标记，其余洞边降级 wire', () => {
    const shape = square({
      points: [[0, 0], [20, 0], [20, 20], [0, 20], [5, 5], [10, 5], [10, 10]],
      faces: [{ loop: [0, 1, 2, 3], holes: [[4, 5, 6]] }],
    });
    const next = deleteEdges(shape, [[4, 5]]);
    expect(next.faces).toEqual([{ loop: [0, 1, 2, 3] }]);
    expect(next.wires).toEqual([[5, 6], [6, 4]]);
  });

  it('没有选中的面 / 边不在拓扑里就抛', () => {
    expect(() => deleteFaces(square(), [])).toThrow(/没有选中/);
    expect(() => deleteEdges(square(), [[0, 2]])).toThrow(/不在面环/);
  });
});

describe('deletePoint', () => {
  it('删方形的右上点：环缩成三角形，索引重排', () => {
    const next = deletePoint(square(), 1);
    expect(next.points).toEqual([[0, 0], [20, 20], [0, 20]]);
    expect(next.faces?.[0]?.loop).toEqual([0, 1, 2]);
  });

  it('删三角形一个点：面破环，剩下那条边降级 wire', () => {
    const shape = square({ points: [[0, 0], [20, 0], [0, 20]], faces: [{ loop: [0, 1, 2] }] });
    const next = deletePoint(shape, 2);
    expect(next.points).toEqual([[0, 0], [20, 0]]);
    expect(next.faces).toEqual([]);
    expect(next.wires).toEqual([[0, 1]]);
  });

  it('删洞环上的点：洞环少于 3 点就解除，面保留', () => {
    const shape = square({
      points: [[0, 0], [20, 0], [20, 20], [0, 20], [5, 5], [10, 5], [10, 10]],
      faces: [{ loop: [0, 1, 2, 3], holes: [[4, 5, 6]] }],
    });
    const next = deletePoint(shape, 6);
    expect(next.faces?.[0]).toEqual({ loop: [0, 1, 2, 3] });
  });

  it('剩不到两个点 / 索引越界就抛', () => {
    const line = square({ points: [[0, 0], [20, 0]], faces: [] });
    expect(() => deletePoint(line, 0)).toThrow(/不足 2 个/);
    expect(() => deletePoint(square(), 9)).toThrow(/不在/);
  });
});



