// M1-05 / M1-06 · 几何圆角：内收插点写回 points / 环 / wire（移植 draw `doc/fillet.js`）。
import { describe, expect, it } from 'vitest';
import { PrototypeSchema } from '../../contract/schema/index';
import type { Prototype } from '../../contract/schema/prototype';
import { filletCorner, filletEdges, filletFaces, ringOrient } from '../../runtime/interpreters/fig-fillet';
import { editPartOf } from '../../runtime/interpreters/fig-part';

const parse = (raw: unknown): Extract<Prototype, { engine: 'fig' }> => {
  const result = PrototypeSchema.safeParse(raw);
  if (!result.success) throw new Error(JSON.stringify(result.error.issues));
  if (result.data.engine !== 'fig') throw new Error(`不是 fig 原型：${result.data.engine}`);
  return result.data;
};

const protoOf = (paint: Record<string, unknown>, extra: Record<string, unknown> = {}) => {
  const points = paint.points as readonly (readonly [number, number])[];
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  return parse({
    kind: 'card',
    engine: 'fig',
    layers: [{ id: 'layer1', name: '图层 1' }],
    bones: [{ id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 }],
    parts: [
      {
        id: 'p',
        bone: 'root',
        box: { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) },
        paint: { type: 'shape', fill: '#fff', ...paint },
        ...extra,
      },
    ],
  });
};

const squarePaint = (extra: Record<string, unknown> = {}) => ({
  points: [[0, 0], [100, 0], [100, 100], [0, 100]],
  faces: [{ loop: [0, 1, 2, 3] }],
  ...extra,
});

const shapeOf = (proto: Extract<Prototype, { engine: 'fig' }>) => {
  const paint = proto.parts[0]?.paint;
  if (paint?.type !== 'shape') throw new Error('不是 shape');
  return paint;
};

describe('filletCorner · 单角内收', () => {
  it('直角：pct 越大两臂内收越多，弧点落在两条臂之间', () => {
    const arc = filletCorner([0, 0], [100, 0], [100, 100], 20, 2);
    expect(arc).not.toBeNull();
    expect(arc).toHaveLength(4);
    expect(arc?.[0]?.[0]).toBeCloseTo(80, 4);
    expect(arc?.[arc.length - 1]?.[0]).toBeCloseTo(100, 4);
    expect(arc?.[arc.length - 1]?.[1]).toBeCloseTo(20, 4);
  });

  it('pct = 0 不圆角；180° 退化为沿边插点', () => {
    expect(filletCorner([0, 0], [100, 0], [100, 100], 0, 2)).toBeNull();
    const straight = filletCorner([0, 0], [100, 0], [200, 0], 20, 2);
    expect(straight).toHaveLength(4);
    expect(straight?.every(([, y]) => Math.abs(y) < 1e-9)).toBe(true);
  });
});

describe('ringOrient', () => {
  it('逆时针为正、顺时针为负', () => {
    expect(ringOrient([[0, 0], [1, 0], [1, 1], [0, 1]])).toBe(1);
    expect(ringOrient([[0, 0], [0, 1], [1, 1], [1, 0]])).toBe(-1);
  });
});

describe('filletFaces · 面圆角', () => {
  it('四角面每个角都倒：四个原角点被压掉，环改写成 12 个弧点', () => {
    const proto = protoOf(squarePaint());
    const out = filletFaces(shapeOf(proto), [0], 20, 1);
    expect(out.corners).toBe(4);
    expect(out.added).toBe(12);
    expect(out.drop).toEqual([0, 1, 2, 3]);
    expect(out.paint.points!).toHaveLength(12);
    expect(out.paint.faces?.[0]?.loop).toHaveLength(12);
    // 面积变小（凸角切料），但仍在原方形内
    const xs = out.paint.points!.map(([x]) => x);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...xs)).toBeLessThanOrEqual(100);
  });

  it('共享角跳过：两方块共一条边时，贴共享边的两个角保持尖角', () => {
    const proto = protoOf({
      points: [[0, 0], [100, 0], [100, 100], [0, 100], [200, 0], [200, 100]],
      faces: [{ loop: [0, 1, 2, 3], holes: [] }, { loop: [1, 4, 5, 2], holes: [] }],
    });
    const out = filletFaces(shapeOf(proto), [0], 20, 2);
    expect(out.corners).toBe(2);
    expect(out.skipped).toBe(2);
  });

  it('有面没选中拒绝；pct 为 0 原样返回（对齐 draw 的还原基准）', () => {
    const proto = protoOf(squarePaint());
    const shape = shapeOf(proto);
    expect(() => filletFaces(shape, [], 20, 2)).toThrow(/先选中要圆角的面/);
    const same = filletFaces(shape, [0], 0, 2);
    expect(same.corners).toBe(0);
    expect(same.paint).toEqual(shape);
  });

  it('洞环也倒：外环 4 角 + 洞环 4 角 = 8 个角', () => {
    const proto = protoOf({
      points: [[0, 0], [100, 0], [100, 100], [0, 100], [20, 20], [80, 20], [80, 80], [20, 80]],
      faces: [{ loop: [0, 1, 2, 3], holes: [[4, 5, 6, 7]] }],
    });
    const out = filletFaces(shapeOf(proto), [0], 10, 1);
    expect(out.corners).toBe(8);
    expect(out.paint.faces?.[0]?.holes?.[0]).toHaveLength(12);
  });
});

describe('filletEdges · 边圆角', () => {
  it('独立线三项链：倒中间角，两端点保留，chainEdges 给出新边', () => {
    const proto = protoOf({ points: [[0, 0], [100, 0], [100, 100]], wires: [[0, 1], [1, 2]] });
    const out = filletEdges(shapeOf(proto), [[0, 1], [1, 2]], 20, 1);
    expect(out.corners).toBe(1);
    expect(out.paint.points!).toHaveLength(5);
    expect(out.paint.wires).toHaveLength(4);
    expect(out.chainEdges).toHaveLength(4);
    // 中间点被压掉、端点 (0,0) 保留
    expect(out.drop).toContain(1);
    expect(out.paint.points?.some(([x, y]) => x === 0 && y === 0)).toBe(true);
  });

  it('空边集 / 真分支拒绝', () => {
    const proto = protoOf({ points: [[0, 0], [100, 0], [100, 100]], wires: [[0, 1], [1, 2]] });
    expect(() => filletEdges(shapeOf(proto), [], 20, 2)).toThrow(/先选中要圆角的边/);
    const branch = protoOf({ points: [[0, 0], [100, 0], [100, 100], [0, 100]], wires: [[0, 1], [0, 2], [0, 3]] });
    expect(() => filletEdges(shapeOf(branch), [[0, 1], [0, 2], [0, 3]], 20, 2)).toThrow(/分支|没有可圆角的角/);
  });

  it('面环上的边圆角：邻边同环才倒，内收点同时拆进共边环', () => {
    const proto = protoOf(squarePaint());
    const out = filletEdges(shapeOf(proto), [[0, 1], [1, 2]], 20, 1);
    expect(out.corners).toBe(1);
    expect(out.paint.faces?.[0]?.loop).toHaveLength(6);
  });
});

describe('fig-part · 圆角编辑接入', () => {
  it('edgeFillet 写回齐面盒，权重表跟着点表对齐', () => {
    const proto = protoOf(squarePaint(), { binds: ['root'], wts: Array.from({ length: 4 }, () => [{ bone: 'root', w: 1 }]) });
    const out = editPartOf(proto, { k: 'edgeFillet', part: 'p', edges: [[0, 1], [1, 2]], pct: 20, segs: 1 });
    const shape = shapeOf(out);
    expect(shape.points).toHaveLength(6);
    expect(out.parts[0]?.wts).toHaveLength(6);
    // 保留的 3 行仍有权重，新增的弧点行补 null
    expect(out.parts[0]?.wts?.filter((row) => row !== null)).toHaveLength(3);  });

  it('faceFillet 从 from 快照重算：连改两次不叠加', () => {
    const proto = protoOf(squarePaint());
    const base = shapeOf(proto);
    const first = editPartOf(proto, { k: 'faceFillet', part: 'p', faces: [0], pct: 20, segs: 1, from: base });
    const second = editPartOf(first, { k: 'faceFillet', part: 'p', faces: [0], pct: 20, segs: 1, from: base });
    expect(second.parts[0]?.paint).toEqual(first.parts[0]?.paint);
  });
});
