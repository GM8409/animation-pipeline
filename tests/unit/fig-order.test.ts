// B8m · 对象态层内重排 / 复制 / 镜像复制（draw 的 `reorderSelection` / `duplicateSelection`）
//
// 判据只证明语义：层内顺序、副本落点、深拷贝、镜像翻点、绑定件拒镜像；不测 UI 坐标。
import { describe, expect, it } from 'vitest';
import { FigProtoShape } from '../../contract/schema/fig';
import type { FigProto } from '../../contract/schema/fig';
import { figEdit } from '../../runtime/interpreters/fig';

const proto = (): FigProto => {
  const result = FigProtoShape.safeParse({
    kind: 'box',
    engine: 'fig',
    layers: [
      { id: 'layer1', name: '层一' },
      { id: 'layer2', name: '层二' },
    ],
    bones: [],
    parts: [
      { id: 'a', layer: 'layer1', name: '矩形 1', box: { x: 0, y: 0, w: 10, h: 10 }, paint: { type: 'shape' } },
      { id: 'b', layer: 'layer2', name: '矩形 2', box: { x: 20, y: 0, w: 10, h: 10 }, paint: { type: 'shape' } },
      { id: 'c', layer: 'layer1', name: '矩形 3', box: { x: 40, y: 0, w: 10, h: 10 }, paint: { type: 'shape' } },
    ],
  });
  if (!result.success) throw new Error(JSON.stringify(result.error.issues));
  return result.data;
};

const ids = (out: FigProto): readonly string[] => out.parts.map((part) => part.id);

describe('层内重排（draw 的 `reorderSelection`）', () => {
  it('置顶：所在层选中件移到层内尾，其他层不动', () => {
    const out = figEdit(proto(), { k: 'reorder', parts: ['a'], where: 'top' });
    expect(ids(out.proto)).toEqual(['c', 'b', 'a']);
    expect(out.proto.parts[1]!.layer).toBe('layer2');
    expect(FigProtoShape.safeParse(out.proto).success).toBe(true);
  });

  it('置底：多选按层分组，各自移到本层头，层内相对顺序保持', () => {
    const out = figEdit(proto(), { k: 'reorder', parts: ['a', 'c'], where: 'bottom' });
    expect(ids(out.proto)).toEqual(['a', 'b', 'c']);
  });

  it('锁定层拒绝，整次不写', () => {
    const locked = { ...proto(), layers: [{ id: 'layer1', name: '层一', locked: true }] };
    expect(() => figEdit(locked, { k: 'reorder', parts: ['a'], where: 'top' })).toThrow(/锁定/);
  });
});

describe('复制 / 镜像复制（draw 的 `duplicateSelection`）', () => {
  it('副本插在源件后一位，id / 名称新生成，返回的 `select` 是副本', () => {
    const out = figEdit(proto(), { k: 'duplicate', parts: ['a'] });
    expect(ids(out.proto)).toEqual(['a', 'part1', 'b', 'c']);
    expect(out.select).toEqual(['part1']);
    expect(out.proto.parts[1]!.name).toBe('矩形 4');
    expect(out.proto.parts[1]!.box).toEqual({ x: 0, y: 0, w: 10, h: 10 });
    expect(out.proto.parts[1]!.paint).toEqual({ type: 'shape' });
    expect(FigProtoShape.safeParse(out.proto).success).toBe(true);
  });

  it('绑定 / 权重原样带过去：复制不是解绑', () => {
    const base = FigProtoShape.parse({
      ...proto(),
      bones: [{ id: 'bone1', parent: null, x: 0, y: 0, ang: 0, len: 10 }],
      parts: [{
        id: 'a', layer: 'layer1', bone: 'bone1', binds: ['bone1'],
        wts: [[{ bone: 'bone1', w: 1 }], [{ bone: 'bone1', w: 1 }], [{ bone: 'bone1', w: 1 }]],
        box: { x: 0, y: 0, w: 10, h: 10 },
        paint: { type: 'shape', points: [[0, 0], [10, 0], [10, 10]] },
      }],
    });
    const out = figEdit(base, { k: 'duplicate', parts: ['a'] });
    const copy = out.proto.parts[1]!;
    expect(copy.bone).toBe('bone1');
    expect(copy.binds).toEqual(['bone1']);
    expect(copy.wts).toEqual(base.parts[0]!.wts);
    expect(copy.wts).not.toBe(base.parts[0]!.wts);
  });

  it('镜像复制翻点、重算盒，源件不动', () => {
    const base = FigProtoShape.parse({
      kind: 'tri', engine: 'fig', layers: [{ id: 'layer1', name: '图层 1' }],
      bones: [],
      parts: [{ id: 'a', box: { x: 0, y: 0, w: 10, h: 5 }, paint: { type: 'shape', points: [[0, 0], [10, 0], [10, 5]] } }],
    });
    const out = figEdit(base, { k: 'duplicate', parts: ['a'], mirror: true });
    expect(out.proto.parts[0]!.paint).toEqual({ type: 'shape', points: [[0, 0], [10, 0], [10, 5]] });
    expect(out.proto.parts[1]!.paint).toEqual({ type: 'shape', points: [[10, 0], [0, 0], [0, 5]] });
    expect(out.proto.parts[1]!.box).toEqual({ x: 0, y: 0, w: 10, h: 5 });
  });

  it('绑定件镜像拒绝：不在翻点后保留错的 binds / wts', () => {
    const base = FigProtoShape.parse({
      kind: 'arm', engine: 'fig', layers: [{ id: 'layer1', name: '图层 1' }],
      bones: [{ id: 'bone1', parent: null, x: 0, y: 0, ang: 0, len: 10 }],
      parts: [{ id: 'a', bone: 'bone1', box: { x: 0, y: 0, w: 10, h: 5 }, paint: { type: 'shape', points: [[0, 0], [10, 0], [10, 5]] } }],
    });
    expect(() => figEdit(base, { k: 'duplicate', parts: ['a'], mirror: true })).toThrow(/部件 "a" 已绑定骨/);
  });

  it('非几何实例镜像拒绝；普通复制仍可', () => {
    const base = FigProtoShape.parse({
      kind: 't', engine: 'fig', layers: [{ id: 'layer1', name: '图层 1' }],
      bones: [],
      parts: [{ id: 't', box: { x: 0, y: 0, w: 10, h: 5 }, paint: { type: 'text', text: 'hi', fontSize: 12 } }],
    });
    expect(() => figEdit(base, { k: 'duplicate', parts: ['t'], mirror: true })).toThrow(/几何实例/);
    expect(figEdit(base, { k: 'duplicate', parts: ['t'] }).select).toEqual(['part1']);
  });
});

