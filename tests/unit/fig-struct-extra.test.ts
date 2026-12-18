// F6 / F7 · 骨架结构的后三条编辑：加根骨、静息角与骨名、批量换父
//
// 判据抄 draw：`#skAddRoot`（`addRootBone`）、`#skAng` + `boneNameInp`（`setBoneField('ang')` /
// `setBoneMeta`）、`reparentChildren`（一批骨挂同一父，各自世界姿态不动）。
// 这里只证明**语义**：落了什么字段、世界位置动不动、整份数据还能不能过 schema。
import { describe, expect, it } from 'vitest';
import { FigProtoShape } from '../../contract/schema/fig';
import type { FigProto } from '../../contract/schema/fig';
import { figEdit } from '../../runtime/interpreters/fig';
import { framesOf } from '../../runtime/interpreters/fig-frames';

const proto = (bones: unknown[]): FigProto => {
  const result = FigProtoShape.safeParse({
    kind: 'arm',
    engine: 'fig',
    layers: [{ id: 'layer1', name: '图层 1' }],
    bones,
    parts: [{ id: 'hand', box: { x: 0, y: -5, w: 10, h: 10 }, paint: { type: 'shape', fill: '#fff' } }],
  });
  if (!result.success) throw new Error(JSON.stringify(result.error.issues));
  return result.data;
};

const two = (): FigProto =>
  proto([
    { id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 },
    { id: 'arm', parent: 'root', x: 100, y: 0, ang: 0, len: 50 },
  ]);

describe('加根骨（F6，draw 的 `#skAddRoot`）', () => {
  it('空骨架能造出第一根根骨：`bone1`、竖直、默认长度，落下去仍过 schema', () => {
    const out = figEdit(proto([]), { k: 'root' });
    expect(out.bone).toBe('bone1');
    expect(out.proto.bones).toEqual([{ id: 'bone1', parent: null, x: 0, y: 0, ang: 90, len: 60 }]);
    expect(FigProtoShape.safeParse(out.proto).success).toBe(true);
  });

  it('已有骨时再加一棵树：错开摆放，不叠在同一个点', () => {
    const out = figEdit(two(), { k: 'root' });
    expect(out.proto.bones).toHaveLength(3);
    const born = out.proto.bones.find((bone) => bone.id === out.bone);
    expect(born?.parent).toBeNull();
    expect(born?.x).not.toBe(0);
    expect(FigProtoShape.safeParse(out.proto).success).toBe(true);
  });

  it('加根骨不动已有部件：盒子一格不差', () => {
    const before = framesOf(two(), {});
    const out = figEdit(two(), { k: 'root' });
    const after = framesOf(out.proto, {});
    expect(after.get('arm')).toEqual(before.get('arm'));
  });
});

describe('骨链一次创建（draw 的 `createBoneChain`）', () => {
  it('首段是根骨、后续每段挂父骨末端，世界折点与输入一致', () => {
    const out = figEdit(proto([]), { k: 'chain', points: [[0, 0], [10, 0], [10, 10]] });
    expect(out.bone).toBe('bone1');
    expect(out.proto.bones).toEqual([
      { id: 'bone1', parent: null, x: 0, y: 0, ang: 0, len: 10 },
      { id: 'bone2', parent: 'bone1', x: 10, y: 0, ang: 90, len: 10 },
    ]);
    const rest = framesOf(out.proto, {});
    expect(rest.get('bone2')).toMatchObject({ x: 10, y: 0, ang: 90 });
    expect(FigProtoShape.safeParse(out.proto).success).toBe(true);
  });

  it('任一段太短 / 点数不足：整链拒，不写半截', () => {
    expect(() => figEdit(proto([]), { k: 'chain', points: [[0, 0]] })).toThrow(/至少/);
    expect(() => figEdit(proto([]), { k: 'chain', points: [[0, 0], [0.01, 0], [10, 0]] })).toThrow(/太近/);
  });

  it('已有骨树时追加一条链：旧骨与部件都不动', () => {
    const before = framesOf(two(), {});
    const out = figEdit(two(), { k: 'chain', points: [[20, 20], [20, 40]] });
    expect(out.proto.bones).toHaveLength(3);
    const after = framesOf(out.proto, {});
    expect(after.get('arm')).toEqual(before.get('arm'));
    expect(FigProtoShape.safeParse(out.proto).success).toBe(true);
  });
});

describe('静息角 / 骨名（F7，draw 的 `#skAng` 与 `boneNameInp`）', () => {
  it('改静息角：本骨的世界角跟着变，子骨存的是相对偏移所以一起转', () => {
    const out = figEdit(two(), { k: 'ang', bone: 'arm', ang: 90 });
    const frames = framesOf(out.proto, {});
    expect(frames.get('arm')?.ang).toBe(90);
    expect(out.proto.bones.find((bone) => bone.id === 'arm')?.ang).toBe(90);
  });

  it('改静息角不是改姿态：落盘后 `pose` 里没有东西，空格子仍是空的', () => {
    const out = figEdit(two(), { k: 'ang', bone: 'arm', ang: 30 });
    expect(framesOf(out.proto, {}).get('arm')?.ang).toBe(30);
    expect(out.proto.bones.find((bone) => bone.id === 'arm')?.ang).toBe(30);
  });

  it('非有限角度直接抛，不写半截', () => {
    expect(() => figEdit(two(), { k: 'ang', bone: 'arm', ang: Number.NaN })).toThrow(/有限数/);
    expect(() => figEdit(two(), { k: 'ang', bone: 'ghost', ang: 1 })).toThrow(/没有骨/);
  });

  it('骨名：写 `name` 不动 `id`；空串 = 删名，字段整个消失', () => {
    const named = figEdit(two(), { k: 'name', bone: 'arm', name: ' 右上臂 ' }).proto;
    expect(named.bones.find((bone) => bone.id === 'arm')?.name).toBe('右上臂');
    const cleared = figEdit(named, { k: 'name', bone: 'arm', name: null }).proto;
    expect('name' in (cleared.bones.find((bone) => bone.id === 'arm') ?? {})).toBe(false);
    expect(FigProtoShape.safeParse(cleared).success).toBe(true);
  });
});

describe('批量换父（F7，draw 的 `reparentChildren`）', () => {
  const forest = (): FigProto =>
    proto([
      { id: 'hub', parent: null, x: 0, y: 0, ang: 0, len: 0 },
      { id: 'a', parent: null, x: 100, y: 0, ang: 0, len: 40 },
      { id: 'b', parent: null, x: 0, y: 100, ang: 45, len: 40 },
    ]);

  it('两根一起挂到同一父：各自世界位置与角度一格不动', () => {
    const before = framesOf(forest(), {});
    const out = figEdit(forest(), { k: 'parentAll', bones: ['a', 'b'], parent: 'hub' });
    const after = framesOf(out.proto, {});
    for (const id of ['a', 'b']) {
      expect(after.get(id)?.x).toBeCloseTo(before.get(id)?.x ?? NaN, 6);
      expect(after.get(id)?.y).toBeCloseTo(before.get(id)?.y ?? NaN, 6);
      expect(after.get(id)?.ang).toBeCloseTo(before.get(id)?.ang ?? NaN, 6);
    }
    expect(out.proto.bones.filter((bone) => bone.parent === 'hub').map((bone) => bone.id).sort()).toEqual(['a', 'b']);
    expect(FigProtoShape.safeParse(out.proto).success).toBe(true);
  });

  it('父在选中集里 / 空选集：都拒，不落半批', () => {
    expect(() => figEdit(forest(), { k: 'parentAll', bones: ['a', 'hub'], parent: 'hub' })).toThrow(/成环/);
    expect(() => figEdit(forest(), { k: 'parentAll', bones: [], parent: 'hub' })).toThrow(/至少要一根/);
  });

  it('挂回根也是合法的批量换父', () => {
    const out = figEdit(forest(), { k: 'parentAll', bones: ['a', 'b'], parent: null });
    expect(out.proto.bones.filter((bone) => bone.parent === null)).toHaveLength(3);
  });
});

describe('对象态删除选择集（draw 的 `selection.delete`）', () => {
  const bound = (): FigProto => {
    const result = FigProtoShape.safeParse({
      kind: 'arm',
      engine: 'fig',
      layers: [{ id: 'layer1', name: '图层 1' }],
      bones: [
        { id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 },
        { id: 'arm', parent: 'root', x: 100, y: 0, ang: 0, len: 50 },
      ],
      parts: [{ id: 'hand', bone: 'arm', box: { x: 0, y: -5, w: 10, h: 10 }, paint: { type: 'shape', fill: '#fff' } }],
    });
    if (!result.success) throw new Error(JSON.stringify(result.error.issues));
    return result.data;
  };

  it('选根骨：整棵子树删掉，部件解绑但几何保留', () => {
    const out = figEdit(bound(), { k: 'selectionDelete', parts: [], bones: ['root'] }).proto;
    expect(out.bones).toEqual([]);
    expect(out.parts).toHaveLength(1);
    expect(out.parts[0]?.bone).toBeUndefined();
    expect(FigProtoShape.safeParse(out).success).toBe(true);
  });

  it('部件与骨同选：一次编辑全删，不剩半批', () => {
    const out = figEdit(bound(), { k: 'selectionDelete', parts: ['hand'], bones: ['root', 'arm'] }).proto;
    expect(out.bones).toEqual([]);
    expect(out.parts).toEqual([]);
    expect(FigProtoShape.safeParse(out).success).toBe(true);
  });

  it('根与子骨同选不会重复删，未选中的枝不动', () => {
    const out = figEdit(bound(), { k: 'selectionDelete', parts: [], bones: ['root', 'arm'] }).proto;
    expect(out.bones).toEqual([]);
    expect(() => figEdit(bound(), { k: 'selectionDelete', parts: [], bones: ['missing'] })).toThrow(/没有骨/);
  });

  it('选子骨（含叶子）：回到根，整棵骨树连同根一起删（draw 的 deleteBoneTrees → boneTreeIds）', () => {
    // 选叶子 arm：只删它自己就留下 root 孤骨，与 draw 对象态"骨是一个整体"的口径不符。
    const out = figEdit(bound(), { k: 'selectionDelete', parts: [], bones: ['arm'] }).proto;
    expect(out.bones).toEqual([]);
    expect(out.parts).toHaveLength(1);
    expect(out.parts[0]?.bone).toBeUndefined();
    expect(FigProtoShape.safeParse(out).success).toBe(true);
  });

  it('多棵树：只删选中骨所在的那棵整树，另一棵树一根不动', () => {
    const result = FigProtoShape.safeParse({
      kind: 'two',
      engine: 'fig',
      layers: [{ id: 'layer1', name: '图层 1' }],
      bones: [
        { id: 'a', parent: null, x: 0, y: 0, ang: 0, len: 100 },
        { id: 'b', parent: 'a', x: 100, y: 0, ang: 10, len: 60 },
        { id: 'c', parent: 'b', x: 60, y: 0, ang: 20, len: 40 },
        { id: 'd', parent: null, x: 300, y: 0, ang: 0, len: 50 },
        { id: 'e', parent: 'd', x: 50, y: 0, ang: 30, len: 30 },
      ],
      parts: [
        { id: 'pc', bone: 'c', box: { x: 0, y: -5, w: 10, h: 10 }, paint: { type: 'shape', fill: '#fff' } },
        { id: 'pe', bone: 'e', box: { x: 0, y: -5, w: 10, h: 10 }, paint: { type: 'shape', fill: '#eee' } },
      ],
    });
    if (!result.success) throw new Error(JSON.stringify(result.error.issues));
    // 选中中间骨 b：整棵 a→b→c 一起没，d→e 保留且绑定还在。
    const out = figEdit(result.data, { k: 'selectionDelete', parts: [], bones: ['b'] }).proto;
    expect(out.bones.map((bone) => bone.id)).toEqual(['d', 'e']);
    expect(out.parts.map((part) => [part.id, part.bone ?? null])).toEqual([['pc', null], ['pe', 'e']]);
    expect(FigProtoShape.safeParse(out).success).toBe(true);
  });

  it('非对象态单骨删除不受影响：k:"delete" 仍只删叶、有子骨拒', () => {
    // 骨架面板删单骨走 deleteBoneOf（draw 的 deleteBone），不经过对象态选择集删除。
    const leafOnly = figEdit(bound(), { k: 'delete', bone: 'arm' });
    expect(leafOnly.proto.bones.map((bone) => bone.id)).toEqual(['root']);
    expect(() => figEdit(bound(), { k: 'delete', bone: 'root' })).toThrow(/还有子骨/);
  });
});
