// B7j · 改结构：改骨长 / 加子骨。往 proto.json 写，不往 clip 写
//
// 测的是**纯函数**：`editBoneOf` 不碰磁盘、不碰 React。三条硬要求：
// 1) 不可变——旧原型一个字节都不改（写盘拿的是新对象，失败也不该把内存改坏）；
// 2) 新骨的 `at` 落在父骨末端、且插在父的子树之后（schema 的"父必须在前"）；
// 3) 改完能过 `PrototypeSchema`（`assertFig` 这条线只有它判，不自造第二份）。
import { describe, expect, it } from 'vitest';
import { PrototypeSchema } from '../../contract/schema/index';
import type { Prototype } from '../../contract/schema/prototype';
import { boneSticksOf, boneTreeOf, editBoneOf } from '../../runtime/bones';

const arm = (bones: unknown[]): Prototype => {
  const tip = (bones[bones.length - 1] as { id: string }).id;
  const result = PrototypeSchema.safeParse({
    kind: 'arm',
    engine: 'fig',
    bones,
    parts: [{ id: 'hand', bone: tip, box: { x: 0, y: -10, w: 20, h: 20 }, paint: { type: 'shape', fill: '#fff' } }],
  });
  if (!result.success) throw new Error(JSON.stringify(result.error.issues));
  return result.data;
};

const three = (): Prototype =>
  arm([
    { id: 'root', parent: null, at: [0, 0], angle: 0, len: 0 },
    { id: 'upper', parent: 'root', at: [0, 0], angle: 0, len: 120 },
    { id: 'fore', parent: 'upper', at: [120, 0], angle: 0, len: 100 },
  ]);

const asFig = (proto: Prototype) => {
  const parsed = PrototypeSchema.safeParse(proto);
  if (!parsed.success) throw new Error(JSON.stringify(parsed.error.issues));
  return parsed.data;
};

describe('editBoneOf · 改骨长', () => {
  it('改 `upper` 到 200：骨链变长、旧原型不动、还能过 schema', () => {
    const before = three();
    const out = editBoneOf(before, { k: 'len', bone: 'upper', len: 200 });
    expect(out?.bone).toBe('upper');
    const after = asFig(out!.proto);

    const reachOf = (proto: Prototype): number => {
      const stick = boneSticksOf(proto, {}).find((item) => item.id === 'fore');
      return Math.hypot(stick!.x2 - stick!.x1, stick!.y2 - stick!.y1);
    };
    // fore 的起点跟着 upper 走：upper 从 120 → 200 后，fore 起点右移 80
    expect(boneSticksOf(after, {}).find((item) => item.id === 'fore')?.x1).toBeCloseTo(200, 6);
    // 但 fore 的**长度**不变：改的是 upper，没有顺手把子的长度也改了
    expect(reachOf(after)).toBeCloseTo(100, 6);
    // 旧原型没被改（不可变）
    expect(boneSticksOf(before, {}).find((item) => item.id === 'fore')?.x1).toBeCloseTo(120, 6);
  });

  it('挂在骨中间的子骨不跟着走（只有 at 恰在旧末端的才挪）', () => {
    const mid = arm([
      { id: 'root', parent: null, at: [0, 0], angle: 0, len: 0 },
      { id: 'upper', parent: 'root', at: [0, 0], angle: 0, len: 120 },
      { id: 'hook', parent: 'upper', at: [40, 0], angle: 0, len: 20 },
    ]);
    const out = editBoneOf(mid, { k: 'len', bone: 'upper', len: 200 });
    expect(boneSticksOf(asFig(out!.proto), {}).find((item) => item.id === 'hook')?.x1).toBeCloseTo(40, 6);
  });

  it('改成 0 合法（零长骨只留关节）；负数 / 骨不存在明确抛', () => {
    const zero = editBoneOf(three(), { k: 'len', bone: 'fore', len: 0 });
    expect(boneSticksOf(asFig(zero!.proto), {}).find((item) => item.id === 'fore')).toMatchObject({ x1: 120, x2: 120 });
    expect(() => editBoneOf(three(), { k: 'len', bone: 'fore', len: -1 })).toThrow(/骨长/);
    expect(() => editBoneOf(three(), { k: 'len', bone: 'nope', len: 10 })).toThrow(/没有骨/);
  });
});

describe('editBoneOf · 加子骨', () => {
  it('加在 `upper` 下：at = 父骨末端、插在子树之后，树深度 2', () => {
    const out = editBoneOf(three(), { k: 'add', parent: 'upper', len: 60 });
    expect(out?.bone).toMatch(/^bone\d+$/);
    const after = asFig(out!.proto);
    const nodes = boneTreeOf(after);
    // root, upper, fore, boneN？—— fore 也是 upper 的子，新骨排在 fore 之后
    expect(nodes.map((node) => node.id)).toEqual(['root', 'upper', 'fore', out!.bone]);
    expect(nodes.find((node) => node.id === out!.bone)?.depth).toBe(2);
    // 起点 = upper 的末端 (120, 0)
    const stick = boneSticksOf(after, {}).find((item) => item.id === out!.bone);
    expect(stick).toMatchObject({ x1: 120, y1: 0 });
    expect(Math.hypot(stick!.x2 - stick!.x1, stick!.y2 - stick!.y1)).toBeCloseTo(60, 6);
  });

  it('加在根下：排在根子树之后（不插到 fore 前面去），且 id 不复用', () => {
    const out = editBoneOf(three(), { k: 'add', parent: 'root' });
    const after = asFig(out!.proto);
    expect(boneTreeOf(after).map((node) => node.id)).toEqual(['root', 'upper', 'fore', out!.bone]);
    expect(boneTreeOf(after).find((node) => node.id === out!.bone)?.depth).toBe(1);
    // 再追加一根：id 顺延，不会撞上刚才那根
    const second = editBoneOf(after, { k: 'add', parent: 'root' });
    expect(second!.bone).not.toBe(out!.bone);
  });

  it('code 引擎没有骨可改：返回 null，不抛', () => {
    const code = PrototypeSchema.parse({ kind: 'spark', engine: 'code', file: 'prototypes/spark/x.js' });
    expect(editBoneOf(code, { k: 'add', parent: 'root' })).toBeNull();
  });
});
