// M1-09 · 拆面 → 新部件（draw `splitFacesOf`：面连同点复制成新实例，源实例消融这几面）。
import { describe, expect, it } from 'vitest';
import { PrototypeSchema } from '../../contract/schema/index';
import type { Prototype } from '../../contract/schema/prototype';
import { splitFacesOf } from '../../runtime/interpreters/fig-face-split';

const parse = (raw: unknown): Extract<Prototype, { engine: 'fig' }> => {
  const result = PrototypeSchema.safeParse(raw);
  if (!result.success) throw new Error(JSON.stringify(result.error.issues));
  if (result.data.engine !== 'fig') throw new Error(`不是 fig 原型：${result.data.engine}`);
  return result.data;
};

/** 两个方块共用 1-2 这条边：0-1-2-3 与 1-4-5-2。 */
const protoOf = (partExtra: Record<string, unknown> = {}) =>
  parse({
    kind: 'card',
    engine: 'fig',
    layers: [{ id: 'layer1', name: '图层 1' }],
    bones: [{ id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 }],
    parts: [
      {
        id: 'board',
        bone: 'root',
        layer: 'layer1',
        name: '板子',
        box: { x: 0, y: 0, w: 200, h: 100 },
        ...partExtra,
        paint: {
          type: 'shape',
          fill: '#7aa2ff',
          stroke: '#2b3d66',
          lineWidth: 2,
          points: [[0, 0], [100, 0], [100, 100], [0, 100], [200, 0], [200, 100]],
          faces: [{ loop: [0, 1, 2, 3] }, { loop: [1, 4, 5, 2] }],
        },
      },
    ],
  });

const shapeOf = (part: { paint: unknown }, name: string) => {
  const paint = (part as { paint: { type: string } }).paint;
  if (paint.type !== 'shape') throw new Error(`${name} 不是 shape`);
  return paint as Extract<Extract<Prototype, { engine: 'fig' }>['parts'][number]['paint'], { type: 'shape' }>;
};

describe('splitFacesOf · 拆面', () => {
  it('选中的面连同点复制成新部件，源部件只剩另一块', () => {
    const proto = protoOf();
    const out = splitFacesOf(proto, 'board', [0]);
    expect(out.partId).toBe('part1');
    expect(out.facesRemoved).toBe(1);
    expect(out.pointsMoved).toBe(4);
    expect(out.proto.parts).toHaveLength(2);
    expect(out.proto.parts[1]?.id).toBe('part1');
    const piece = shapeOf(out.proto.parts[1]!, '新部件');
    expect(piece.points).toHaveLength(4);
    expect(piece.faces).toHaveLength(1);
    const source = shapeOf(out.proto.parts[0]!, '源部件');
    expect(source.points).toHaveLength(4);
    expect(source.faces).toHaveLength(1);
  });

  it('新部件继承画法 / 骨 / 图层，名字带「· 分片」，盒按自己的点算', () => {
    const out = splitFacesOf(protoOf(), 'board', [1]);
    const piece = out.proto.parts[1]!;
    expect(piece.bone).toBe('root');
    expect(piece.layer).toBe('layer1');
    expect(piece.name).toBe('板子 · 分片');
    expect(piece.box).toEqual({ x: 100, y: 0, w: 100, h: 100 });
    const paint = shapeOf(piece, '新部件');
    expect(paint.fill).toBe('#7aa2ff');
    expect(paint.stroke).toBe('#2b3d66');
    expect(paint.lineWidth).toBe(2);
  });

  it('新部件排在源部件后面一位', () => {
    const proto = protoOf();
    const out = splitFacesOf(proto, 'board', [0]);
    expect(out.proto.parts.map((part) => part.id)).toEqual(['board', 'part1']);
  });

  it('全部面都选：拒绝（源部件会只剩点）', () => {
    expect(() => splitFacesOf(protoOf(), 'board', [0, 1])).toThrow(/全部的面/);
  });

  it('没选面 / 索引越界：拒绝', () => {
    expect(() => splitFacesOf(protoOf(), 'board', [])).toThrow(/先选中/);
    expect(() => splitFacesOf(protoOf(), 'board', [9])).toThrow(/先选中/);
  });

  it('逐点权重按搬走的点取子集（binds 跟着带）', () => {
    const w = [{ bone: 'root', w: 1 }];
    const out = splitFacesOf(protoOf({ wts: [w, w, w, w, w, w], binds: ['root'] }), 'board', [0]);
    const piece = out.proto.parts[1]!;
    expect(piece.wts).toHaveLength(4);
    expect(piece.binds).toEqual(['root']);
    expect(out.proto.parts[0]?.wts).toHaveLength(4);
  });
});
