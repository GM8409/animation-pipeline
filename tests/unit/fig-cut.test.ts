// B8m · 闭合环减面：洞 / 贴边缺口 / 整圈删面。照 draw `meshCutFaceByLoop` 的边异或口径。
import { describe, expect, it } from 'vitest';
import { PrototypeSchema } from '../../contract/schema/index';
import type { Prototype } from '../../contract/schema/prototype';
import { cutByEdges } from '../../runtime/interpreters/fig-cut';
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
