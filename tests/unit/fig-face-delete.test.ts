// M1-07 · 两档删面：删除整面（专属边落 wire）vs 删面清边（专属边一起清，公共边 / 已有 wire 保留）。
import { describe, expect, it } from 'vitest';
import { PrototypeSchema } from '../../contract/schema/index';
import type { Prototype } from '../../contract/schema/prototype';
import { deleteFaces, deleteFacesClean } from '../../runtime/interpreters/fig-face-delete';
import { editPartOf } from '../../runtime/interpreters/fig-part';

const parse = (raw: unknown): Extract<Prototype, { engine: 'fig' }> => {
  const result = PrototypeSchema.safeParse(raw);
  if (!result.success) throw new Error(JSON.stringify(result.error.issues));
  if (result.data.engine !== 'fig') throw new Error(`不是 fig 原型：${result.data.engine}`);
  return result.data;
};

/** 两个方块共用 1-2 这条边：0-1-2-3 与 1-4-5-2。 */
const protoOf = (wires: readonly (readonly [number, number])[] = []) => {
  const points = [[0, 0], [100, 0], [100, 100], [0, 100], [200, 0], [200, 100]];
  return parse({
    kind: 'card',
    engine: 'fig',
    layers: [{ id: 'layer1', name: '图层 1' }],
    bones: [{ id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 }],
    parts: [
      {
        id: 'p',
        bone: 'root',
        box: { x: 0, y: 0, w: 200, h: 100 },
        paint: {
          type: 'shape',
          fill: '#fff',
          points,
          faces: [{ loop: [0, 1, 2, 3] }, { loop: [1, 4, 5, 2] }],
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

const wireKeys = (paint: { wires?: readonly (readonly [number, number])[] }) =>
  new Set((paint.wires ?? []).map(([a, b]) => (a < b ? `${a}-${b}` : `${b}-${a}`)));

describe('deleteFaces · 删除整面', () => {
  it('只删面：专属边降级 wire，公共边不落 wire', () => {
    const paint = deleteFaces(shapeOf(protoOf()), [0]);
    expect(paint.faces).toHaveLength(1);
    expect(wireKeys(paint)).toEqual(new Set(['0-1', '0-3', '2-3']));
  });

  it('已有 wire 原样保留', () => {
    const paint = deleteFaces(shapeOf(protoOf([[0, 1]])), [0]);
    expect(wireKeys(paint).has('0-1')).toBe(true);
    expect(wireKeys(paint).size).toBe(3);
  });

  it('没选面拒绝', () => {
    expect(() => deleteFaces(shapeOf(protoOf()), [])).toThrow(/没有选中的面/);
  });
});

describe('deleteFacesClean · 删面清边', () => {
  it('面对面：专属 3 条边清掉，公共边 1-2 保留在另一面上，不产生 wire', () => {
    const out = deleteFacesClean(shapeOf(protoOf()), [0]);
    expect(out.facesRemoved).toBe(1);
    expect(out.edgesRemoved).toBe(3);
    expect(out.paint.faces).toHaveLength(1);
    expect(out.paint.wires).toBeUndefined();
  });

  it('已有 wire 占着的边不算被清掉', () => {
    const out = deleteFacesClean(shapeOf(protoOf([[0, 1]])), [0]);
    expect(out.edgesRemoved).toBe(2);
    expect(wireKeys(out.paint)).toEqual(new Set(['0-1']));
  });
});

describe('fig-part · 两档删面接入', () => {
  it('faceDelete 走现有 kind，faceDeleteClean 清边且点表不动', () => {
    const proto = protoOf();
    const plain = editPartOf(proto, { k: 'faceDelete', part: 'p', faces: [0] });
    expect(wireKeys(shapeOf(plain)).size).toBe(3);
    const clean = editPartOf(proto, { k: 'faceDeleteClean', part: 'p', faces: [0] });
    expect(shapeOf(clean).points).toHaveLength(6);
    expect(shapeOf(clean).wires).toBeUndefined();
  });
});
