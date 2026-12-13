// M1-08 · 消融面 / 融并面（draw `meshMeltFaces` / `meshDissolveFaces`）。
import { describe, expect, it } from 'vitest';
import { PrototypeSchema } from '../../contract/schema/index';
import type { Prototype } from '../../contract/schema/prototype';
import { dissolveFaces } from '../../runtime/interpreters/fig-face-dissolve';
import { meltFaces } from '../../runtime/interpreters/fig-face-melt';
import { editPartOf } from '../../runtime/interpreters/fig-part';

const parse = (raw: unknown): Extract<Prototype, { engine: 'fig' }> => {
  const result = PrototypeSchema.safeParse(raw);
  if (!result.success) throw new Error(JSON.stringify(result.error.issues));
  if (result.data.engine !== 'fig') throw new Error(`不是 fig 原型：${result.data.engine}`);
  return result.data;
};

/** 两个方块共用 1-2 这条边：0-1-2-3 与 1-4-5-2；`wts` / `wires` 按需附加。 */
const protoOf = (extra: Record<string, unknown> = {}, partExtra: Record<string, unknown> = {}) => {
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
        ...partExtra,
        paint: {
          type: 'shape',
          fill: '#fff',
          points,
          faces: [{ loop: [0, 1, 2, 3] }, { loop: [1, 4, 5, 2] }],
          ...extra,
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

describe('meltFaces · 消融面', () => {
  it('删面清边 + 收走只剩它用的点（0 与 3）', () => {
    const out = meltFaces(shapeOf(protoOf()), [0]);
    expect(out.facesRemoved).toBe(1);
    expect(out.edgesRemoved).toBe(3);
    expect(out.pointsRemoved).toBe(2);
    expect(out.dropped).toEqual([0, 3]);
    expect(out.paint.points).toHaveLength(4);
    expect(out.paint.faces).toHaveLength(1);
    expect(out.paint.wires).toBeUndefined();
  });

  it('被 wire 用着的点不收', () => {
    const out = meltFaces(shapeOf(protoOf({ wires: [[0, 3]] })), [0]);
    expect(out.pointsRemoved).toBe(0);
    expect(out.paint.points).toHaveLength(6);
  });

  it('全部面都选中时拒绝，别让实例只剩点', () => {
    expect(() => meltFaces(shapeOf(protoOf()), [0, 1])).toThrow(/全部的面都选中/);
  });

  it('走 fig-part：点收走、逐点权重跟着删行', () => {
    const one = [{ bone: 'root', w: 1 }];
    const wts = [one, one, one, one, one, one];
    const out = editPartOf(protoOf({}, { wts, binds: ['root'] }), { k: 'faceMelt', part: 'p', faces: [0] });
    expect(shapeOf(out).points).toHaveLength(4);
    expect(out.parts[0]?.wts).toHaveLength(4);
  });
});

describe('dissolveFaces · 融并面', () => {
  it('两个相邻面合成一个，点表不动', () => {
    const out = dissolveFaces(shapeOf(protoOf()), [0, 1]);
    expect(out.merged).toBe(1);
    expect(out.paint.faces).toHaveLength(1);
    expect(out.paint.faces?.[0]?.loop).toHaveLength(6);
    expect(out.paint.points).toHaveLength(6);
    expect(out.paint.wires).toBeUndefined();
  });

  it('只选一个面拒绝', () => {
    expect(() => dissolveFaces(shapeOf(protoOf()), [0])).toThrow(/至少选中两个面/);
  });

  it('没有公共边拒绝', () => {
    const paint = {
      ...shapeOf(protoOf()),
      points: [[0, 0], [50, 0], [50, 50], [0, 50], [200, 0], [250, 0], [250, 50], [200, 50]] as [number, number][],
      faces: [{ loop: [0, 1, 2, 3] }, { loop: [4, 5, 6, 7] }],
    };
    expect(() => dissolveFaces(paint, [0, 1])).toThrow(/没有公共边/);
  });

  it('走 fig-part：面数 2 → 1', () => {
    const out = editPartOf(protoOf(), { k: 'faceDissolve', part: 'p', faces: [0, 1] });
    expect(shapeOf(out).faces).toHaveLength(1);
  });
});
