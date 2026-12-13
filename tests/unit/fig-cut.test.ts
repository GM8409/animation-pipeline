// B8m · 闭合环减面：洞 / 贴边缺口 / 整圈删面。照 draw `meshCutFaceByLoop` 的边异或口径。
import { describe, expect, it } from 'vitest';
import { PrototypeSchema } from '../../contract/schema/index';
import type { Prototype } from '../../contract/schema/prototype';
import { cutByEdges, fillFaceByEdges, splitFaceByChord } from '../../runtime/interpreters/fig-cut';
import { editPartOf } from '../../runtime/interpreters/fig-part';

const parse = (raw: unknown): Extract<Prototype, { engine: 'fig' }> => {
  const result = PrototypeSchema.safeParse(raw);
  if (!result.success) throw new Error(JSON.stringify(result.error.issues));
  if (result.data.engine !== 'fig') throw new Error(`不是 fig 原型：${result.data.engine}`);
  return result.data;
};

const square = (extra: readonly (readonly [number, number])[] = [], wires: readonly (readonly [number, number])[] = []) => {
  const points = [
    [0, 0],
    [100, 0],
    [100, 100],
    [0, 100],
    ...extra,
  ] as const;
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const box = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  return parse({
    kind: 'card',
    engine: 'fig',
    layers: [{ id: 'layer1', name: '图层 1' }],
    bones: [{ id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 }],
    parts: [
      {
        id: 'p',
        bone: 'root',
        box,
        paint: {
          type: 'shape',
          fill: '#fff',
          points,
          faces: [{ loop: [0, 1, 2, 3] }],
          ...(wires.length > 0 ? { wires } : {}),
        },
      },
    ],
  });
};

const shapeOf = (proto: Extract<Prototype, { engine: 'fig' }>) => {
  const paint = proto.parts[0]?.paint;
  if (paint?.type !== 'shape') throw new Error('不是 shape');
  return paint;
};

describe('splitFaceByChord · 同面外环连线切面', () => {
  it('四角面的对角连线切成两个三角面，wire 被吸收', () => {
    const before = square();
    const { paint, split } = splitFaceByChord(shapeOf(before), 0, 2);
    expect(split).toBe(true);
    expect(paint.faces).toEqual([
      { loop: [0, 1, 2], holes: [] },
      { loop: [2, 3, 0], holes: [] },
    ]);
    expect(paint.wires ?? []).toEqual([]);
  });

  it('弦穿过洞就不切，面与 wire 原样', () => {
    const before = square(
      [
        [40, 40],
        [60, 40],
        [60, 60],
        [40, 60],
      ],
      [
        [4, 5],
        [5, 6],
        [6, 7],
        [7, 4],
      ],
    );
    const holed = parse(editPartOf(before, { k: 'holeCut', part: 'p', edges: [[4, 5], [5, 6], [6, 7], [7, 4]] }));
    const paint = shapeOf(holed);
    const out = splitFaceByChord(paint, 0, 2);
    expect(out.split).toBe(false);
    expect(out.paint.faces).toEqual(paint.faces);
  });

  it('两点不在同一面外环上就不切', () => {
    const before = square([[50, 50]], [[0, 4]]);
    const out = splitFaceByChord(shapeOf(before), 0, 4);
    expect(out.split).toBe(false);
  });
});

describe('cutFaceByLoop · 洞', () => {
  it('面内闭合环减成洞：外环不动、洞挂在同一个面上', () => {
    const before = square(
      [
        [30, 30],
        [70, 30],
        [70, 70],
        [30, 70],
      ],
      [
        [4, 5],
        [5, 6],
        [6, 7],
        [7, 4],
      ],
    );
    const after = parse(editPartOf(before, { k: 'holeCut', part: 'p', edges: [[4, 5], [5, 6], [6, 7], [7, 4]] }));
    const paint = shapeOf(after);
    expect(paint.faces).toEqual([{ loop: [0, 1, 2, 3], holes: [[4, 5, 6, 7]] }]);
    // 环边仍是 wire（不属于任何面）
    expect(new Set((paint.wires ?? []).map(([a, b]) => `${a}-${b}`))).toEqual(
      new Set(['4-5', '5-6', '6-7', '7-4']),
    );
  });

  it('贴边缺口：环借用一条面边，切完面少一个角', () => {
    const before = square([[50, 0]], [
      [0, 4],
      [4, 1],
    ]);
    const after = parse(editPartOf(before, { k: 'holeCut', part: 'p', edges: [[0, 4], [4, 1], [0, 1]] }));
    const paint = shapeOf(after);
    expect(paint.faces).toHaveLength(1);
    expect([...(paint.faces?.[0]?.loop ?? [])].sort()).toEqual([0, 1, 2, 3, 4]);
    expect(paint.faces?.[0]?.holes ?? []).toEqual([]);
    // 被切掉的那条面边照 draw 降级成 wire（draw `topo.js:1040-1053` 同口径）
    expect(paint.wires ?? []).toEqual([[0, 1]]);
  });

  it('整圈沿面边界：面删掉，边界降级成 wire', () => {
    const before = square();
    const after = parse(
      editPartOf(before, {
        k: 'holeCut',
        part: 'p',
        edges: [[0, 1], [1, 2], [2, 3], [3, 0]],
      }),
    );
    const paint = shapeOf(after);
    expect(paint.faces).toEqual([]);
    expect(new Set((paint.wires ?? []).map(([a, b]) => `${a}-${b}`))).toEqual(
      new Set(['0-1', '1-2', '2-3', '3-0']),
    );
  });

  it('环横穿面边界就拒，不动面', () => {
    const before = square(
      [
        [50, 50],
        [150, 50],
        [50, 150],
      ],
      [
        [4, 5],
        [5, 6],
        [6, 4],
      ],
    );
    expect(() => cutByEdges(shapeOf(before), [[4, 5], [5, 6], [6, 4]])).toThrow(/横穿/);
  });

  it('开口的线不成环就拒', () => {
    const before = square();
    const paint = shapeOf(before);
    expect(() => cutByEdges(paint, [[0, 1], [1, 2]])).toThrow(/没有围成闭合环/);
  });

  it('环完全在面外：没有圈住任何面，明确抛', () => {
    const before = square(
      [
        [200, 200],
        [240, 200],
        [240, 240],
      ],
      [
        [4, 5],
        [5, 6],
        [6, 4],
      ],
    );
    expect(() => cutByEdges(shapeOf(before), [[4, 5], [5, 6], [6, 4]])).toThrow(/没有圈住任何面/);
  });
});

describe('fillFaceByEdges · 独立边围面', () => {
  const tri = (wires: readonly (readonly [number, number])[]) => square([[100, 50]], wires);

  it('三条 wire 围成三角：wire 收掉、加一个面，点表不动', () => {
    const paint = shapeOf(tri([[0, 4], [4, 1], [1, 0]]));
    const next = fillFaceByEdges(paint, [[0, 4], [4, 1], [1, 0]]);
    expect(next.faces).toHaveLength(2);
    expect(next.faces?.[1]?.loop.length).toBe(3);
    expect(next.wires).toBeUndefined();
    expect(next.points).toEqual(paint.points);
  });

  it('只收选中的那几条：没选中的 wire 留着', () => {
    const paint = shapeOf(tri([[0, 4], [4, 1], [1, 0], [2, 3]]));
    const next = fillFaceByEdges(paint, [[0, 4], [4, 1], [1, 0]]);
    expect(next.wires).toEqual([[2, 3]]);
  });

  it('不够三条 / 含面边 / 开口 / 分叉都拒绝', () => {
    const paint = shapeOf(tri([[0, 4], [4, 1], [1, 0]]));
    expect(() => fillFaceByEdges(paint, [[0, 4], [4, 1]])).toThrow('至少需要 3 条边');
    expect(() => fillFaceByEdges(paint, [[2, 3], [0, 4], [4, 1]])).toThrow('只能从独立边');
    expect(() => fillFaceByEdges(paint, [[0, 4], [4, 1], [1, 2]])).toThrow();
  });

  it('走编辑接口：faceFill 改完 faces +1', () => {
    const proto = tri([[0, 4], [4, 1], [1, 0]]);
    const next = editPartOf(proto, { k: 'faceFill', part: 'p', edges: [[0, 4], [4, 1], [1, 0]] });
    expect(shapeOf(next).faces).toHaveLength(2);
  });
});


