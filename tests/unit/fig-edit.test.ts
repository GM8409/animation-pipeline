// B7j · 改结构：改骨长 / 加子骨。往 proto.json 写，不往 clip 写
//
// 测的是**纯函数**：`editBoneOf` 不碰磁盘、不碰 React。三条硬要求：
// 1) 不可变——旧原型一个字节都不改（写盘拿的是新对象，失败也不该把内存改坏）；
// 2) 新骨的 `at` 落在父骨末端、且插在父的子树之后（schema 的"父必须在前"）；
// 3) 改完能过 `PrototypeSchema`（`assertFig` 这条线只有它判，不自造第二份）。
import { describe, expect, it } from 'vitest';
import { PrototypeSchema } from '../../contract/schema/index';
import type { Prototype } from '../../contract/schema/prototype';
import { boneSticksOf, boneTreeOf, editBoneOf, parentChoicesOf } from '../../runtime/bones';

const arm = (bones: unknown[]): Prototype => {
  const tip = (bones[bones.length - 1] as { id: string }).id;
  const result = PrototypeSchema.safeParse({
    kind: 'arm',
    engine: 'fig',
    layers: [{ id: 'layer1', name: '图层 1' }],
    bones,
    parts: [{ id: 'hand', bone: tip, box: { x: 0, y: -10, w: 20, h: 20 }, paint: { type: 'shape', fill: '#fff' } }],
  });
  if (!result.success) throw new Error(JSON.stringify(result.error.issues));
  return result.data;
};

const three = (): Prototype =>
  arm([
    { id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 },
    { id: 'upper', parent: 'root', x: 0, y: 0, ang: 0, len: 120 },
    { id: 'fore', parent: 'upper', x: 120, y: 0, ang: 0, len: 100 },
  ]);

/** 过一遍 schema，并收窄到 fig 分支（本文件所有断言都只看骨与部件）。 */
const asFig = (proto: Prototype): Extract<Prototype, { engine: 'fig' }> => {
  const parsed = PrototypeSchema.safeParse(proto);
  if (!parsed.success) throw new Error(JSON.stringify(parsed.error.issues));
  if (parsed.data.engine !== 'fig') throw new Error(`不是 fig 原型：${parsed.data.engine}`);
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
      { id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 },
      { id: 'upper', parent: 'root', x: 0, y: 0, ang: 0, len: 120 },
      { id: 'hook', parent: 'upper', x: 40, y: 0, ang: 0, len: 20 },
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

// 抄 draw `test_reparent_keeps_world_pose_and_follows_parent` /
// `test_reparent_rejects_cycles_and_dock_select_works`：换父 = 换参照系记账，
// 关节与末端在世界里一格都不动；成环与自己挂自己直接拒。
describe('editBoneOf · 换父骨', () => {
  // 三根呈 L 形：upper 沿 +x，fore 相对 upper 转 90° 朝下——角度不共线才能验出"世界角也要保住"。
  const elbow = (): Prototype =>
    arm([
      { id: 'hip', parent: null, x: 0, y: 0, ang: 0, len: 40 },
      { id: 'upper', parent: 'hip', x: 40, y: 0, ang: 0, len: 120 },
      // x 是相对父骨的偏移：接在 upper 的末端 = upper 的长度 120（世界位置 40+120=160）
      { id: 'fore', parent: 'upper', x: 120, y: 0, ang: 90, len: 100 },
    ]);

  const joint = (proto: Prototype, id: string) => boneSticksOf(proto, {}).find((item) => item.id === id)!;

  it('upper 从 hip 改挂到根：关节与末端都不动，父变成 null，schema 仍过', () => {
    const before = elbow();
    const out = editBoneOf(before, { k: 'parent', bone: 'upper', parent: null });
    const after = asFig(out!.proto);
    const a = joint(before, 'upper');
    const b = joint(after, 'upper');
    expect(b.x1).toBeCloseTo(a.x1, 6);
    expect(b.y1).toBeCloseTo(a.y1, 6);
    expect(b.x2).toBeCloseTo(a.x2, 6);
    expect(b.y2).toBeCloseTo(a.y2, 6);
    expect(boneTreeOf(after).find((node) => node.id === 'upper')?.parent).toBeNull();
    // 子骨 fore 一个数都没动，世界位置自然也不动
    expect(joint(after, 'fore').x1).toBeCloseTo(joint(before, 'fore').x1, 6);
  });

  it('再挂回去：世界末端仍然不动（往返不漂）', () => {
    const back = asFig(editBoneOf(elbow(), { k: 'parent', bone: 'upper', parent: null })!.proto);
    const again = asFig(editBoneOf(back, { k: 'parent', bone: 'upper', parent: 'hip' })!.proto);
    const a = joint(elbow(), 'upper');
    const b = joint(again, 'upper');
    expect(b.x2).toBeCloseTo(a.x2, 6);
    expect(b.y2).toBeCloseTo(a.y2, 6);
  });

  it('挂到更晚出现的骨上：数组按树序重排（父先子后），世界位置仍不动', () => {
    // tail 在数组末尾；把 hip 挂到 tail 下 = 父比子晚出现，必须重排
    const late = arm([
      { id: 'hip', parent: null, x: 0, y: 0, ang: 0, len: 40 },
      { id: 'upper', parent: 'hip', x: 40, y: 0, ang: 0, len: 0 },
      { id: 'tail', parent: null, x: 0, y: 300, ang: 0, len: 50 },
    ]);
    const before = joint(late, 'hip');
    const out = editBoneOf(late, { k: 'parent', bone: 'hip', parent: 'tail' });
    const after = asFig(out!.proto);
    const order = boneTreeOf(after).map((node) => node.id);
    expect(order.indexOf('tail')).toBeLessThan(order.indexOf('hip'));
    expect(joint(after, 'hip').x1).toBeCloseTo(before.x1, 6);
    expect(joint(after, 'hip').y1).toBeCloseTo(before.y1, 6);
  });

  it('成环与自己挂自己都拒：父不变、不产出新原型', () => {
    const proto = elbow();
    expect(() => editBoneOf(proto, { k: 'parent', bone: 'hip', parent: 'fore' })).toThrow(/成环/);
    expect(() => editBoneOf(proto, { k: 'parent', bone: 'hip', parent: 'hip' })).toThrow(/成环/);
    expect(() => editBoneOf(proto, { k: 'parent', bone: 'upper', parent: 'nope' })).toThrow(/没有骨/);
    // 拒掉之后原原型一根骨都没动
    expect(boneTreeOf(proto).map((node) => node.id)).toEqual(['hip', 'upper', 'fore']);
  });
});

// 抄 draw `test_drag_bone_end_changes_length_and_undo` 的前半段：拖末端一次改两件事——
// 长度与朝向；**接在旧末端上的子骨跟到新末端**（`test_added_child_stays_connected_to_parent_end`）。
describe('editBoneOf · 拖末端', () => {
  const chain = (): Prototype =>
    arm([
      { id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 },
      { id: 'upper', parent: 'root', x: 0, y: 0, ang: 0, len: 120 },
      { id: 'fore', parent: 'upper', x: 120, y: 0, ang: 0, len: 100 },
      // hand 接在 fore 的末端：局部偏移 = fore 的长度 100（世界位置 220）
      { id: 'hand', parent: 'fore', x: 100, y: 0, ang: 0, len: 40 },
    ]);

  const stick = (proto: Prototype, id: string) => boneSticksOf(proto, {}).find((item) => item.id === id)!;

  it('拖 fore 末端到「朝下 200」：len 变 200、朝向变 90°，子骨跟到新末端', () => {
    const out = editBoneOf(chain(), { k: 'end', bone: 'fore', worldAng: 90, len: 200 });
    const after = asFig(out!.proto);
    const fore = stick(after, 'fore');
    expect(Math.hypot(fore.x2 - fore.x1, fore.y2 - fore.y1)).toBeCloseTo(200, 6);
    expect(fore.y2).toBeCloseTo(200, 6);
    expect(fore.x2).toBeCloseTo(120, 6);
    // hand 原来接着 fore 的旧末端 (220,0)，现在接新末端 (120,200)
    const hand = stick(after, 'hand');
    expect(hand.x1).toBeCloseTo(120, 6);
    expect(hand.y1).toBeCloseTo(200, 6);
  });

  it('带姿态拖：落盘的是静息角，不带 pose 那一截（否则拖一次静息角就被写歪）', () => {
    // 视图里 fore 是 90（静息）+ 20（pose）= 110；指针拖到同一个 110 不该改结构角
    const out = editBoneOf(chain(), { k: 'end', bone: 'fore', worldAng: 110, len: 100, pose: { fore: 20 } });
    const after = asFig(out!.proto);
    expect(stick(after, 'fore').y2).toBeCloseTo(100, 6);
    // 再按无姿态看：仍是 90°，说明存的是静息角
    expect(stick(after, 'fore').x2).toBeCloseTo(120, 6);
  });

  it('负数长度 / 非有限角 / 骨不存在都明确抛', () => {
    expect(() => editBoneOf(chain(), { k: 'end', bone: 'fore', worldAng: 0, len: -1 })).toThrow(/骨长/);
    expect(() => editBoneOf(chain(), { k: 'end', bone: 'fore', worldAng: Number.NaN, len: 10 })).toThrow(/骨角/);
    expect(() => editBoneOf(chain(), { k: 'end', bone: 'nope', worldAng: 0, len: 10 })).toThrow(/没有骨/);
  });
});

// 抄 draw 的 `deleteBone`（`test_pose_deforms_bound_instance_and_unbind_restores` 尾部）：
// 有子骨先拒；骨上的部件**解绑成无骨**（几何精确停在原位，靠 `part.rot` 保朝向）——2026-12-12 改口，
// 旧注释写的是"改挂父骨"（会把部件拖到另一根骨的姿态里）。
describe('editBoneOf · 删骨', () => {
  it('删一根没有子骨、没有部件的末骨：只少这一根，别的骨与部件一个数都不动', () => {
    // 部件挂在 upper 上，tail 是"光骨"——这才是能删的那种
    const result = PrototypeSchema.safeParse({
      kind: 'arm',
      engine: 'fig',
      layers: [{ id: 'layer1', name: '图层 1' }],
      bones: [
        { id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 },
        { id: 'upper', parent: 'root', x: 0, y: 0, ang: 0, len: 120 },
        { id: 'tail', parent: 'upper', x: 120, y: 0, ang: 0, len: 30 },
      ],
      parts: [{ id: 'hand', bone: 'upper', box: { x: 0, y: -10, w: 20, h: 20 }, paint: { type: 'shape', fill: '#fff' } }],
    });
    if (!result.success) throw new Error(JSON.stringify(result.error.issues));
    const proto = asFig(result.data);
    const out = editBoneOf(proto, { k: 'delete', bone: 'tail' });
    expect(out).not.toBeNull();
    const after = asFig(out!.proto);
    expect(boneTreeOf(after).map((node) => node.id)).toEqual(['root', 'upper']);
    expect(after.bones.find((bone) => bone.id === 'upper')?.len).toBe(120);
    expect(after.parts.map((part) => part.id)).toEqual(['hand']);
    // 原原型不变（不可变：写盘拿的是新对象）
    expect(boneTreeOf(proto).map((node) => node.id)).toEqual(['root', 'upper', 'tail']);
  });

  it('有子骨时拒：理由里点名子骨，原型不动（draw 原话"先删子骨"）', () => {
    const proto = three();
    expect(() => editBoneOf(proto, { k: 'delete', bone: 'upper' })).toThrow(/还有子骨（fore）/);
    expect(boneTreeOf(proto).map((node) => node.id)).toEqual(['root', 'upper', 'fore']);
  });

  it('末骨上挂着部件也能删：部件解绑成无骨、几何一个数都不动（draw 的 shape 解绑后仍在）', () => {
    // `three()` 的末骨 fore 上挂着 hand（box 左上 (0,-10)，20×20 → 中心相对 fore 原点 (10,0)）
    const proto = three();
    const out = editBoneOf(proto, { k: 'delete', bone: 'fore' });
    const after = asFig(out!.proto);
    expect(boneTreeOf(after).map((node) => node.id)).toEqual(['root', 'upper']);
    const part = after.parts.find((item) => item.id === 'hand')!;
    // fore 静息在 (120,0)、ang 0、unit 1 → 中心原样落在实例局部 (130,0)
    expect(part.bone).toBeUndefined();
    expect(part.box).toMatchObject({ x: 120, y: -10, w: 20, h: 20 });
    expect(part.rot).toBeUndefined();
  });

  it('骨有转角时解绑要带 `rot`：世界朝向不丢（不然矩形会被摆歪）', () => {
    const result = PrototypeSchema.safeParse({
      kind: 'arm',
      engine: 'fig',
      layers: [{ id: 'layer1', name: '图层 1' }],
      bones: [
        { id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 },
        { id: 'upper', parent: 'root', x: 0, y: 0, ang: 0, len: 120 },
        { id: 'fore', parent: 'upper', x: 120, y: 0, ang: 90, len: 100 },
      ],
      parts: [{ id: 'hand', bone: 'fore', box: { x: 0, y: -10, w: 20, h: 20 }, paint: { type: 'shape', fill: '#fff' } }],
    });
    if (!result.success) throw new Error(JSON.stringify(result.error.issues));
    const out = editBoneOf(asFig(result.data), { k: 'delete', bone: 'fore' });
    const part = asFig(out!.proto).parts.find((item) => item.id === 'hand')!;
    expect(part.bone).toBeUndefined();
    // 中心 (10,0) 绕 fore 原点转 90° → (0,10)，再加 fore 原点 (120,0) → (120,10)
    expect(part.box.x).toBeCloseTo(110, 6);
    expect(part.box.y).toBeCloseTo(0, 6);
    expect(part.rot).toBeCloseTo(90, 6);
  });

  it('根骨也能删：它的部件一样解绑成无骨（没有"必须先挪走"这一说）', () => {
    const result = PrototypeSchema.safeParse({
      kind: 'arm',
      engine: 'fig',
      layers: [{ id: 'layer1', name: '图层 1' }],
      bones: [{ id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 }],
      parts: [{ id: 'hand', bone: 'root', box: { x: 0, y: -10, w: 20, h: 20 }, paint: { type: 'shape', fill: '#fff' } }],
    });
    if (!result.success) throw new Error(JSON.stringify(result.error.issues));
    const out = editBoneOf(asFig(result.data), { k: 'delete', bone: 'root' });
    const after = asFig(out!.proto);
    expect(after.bones).toEqual([]);
    expect(after.parts[0]?.bone).toBeUndefined();
  });

  it('骨不存在时抛，不静默当成功', () => {
    expect(() => editBoneOf(three(), { k: 'delete', bone: 'nope' })).toThrow(/没有骨/);
  });
});

// 抄 draw `test_reparent_rejects_cycles_and_dock_select_works` 的下拉断言：
// 选项里必须有 ""（根）与合法父骨，不许出现自己和后代——否则人一点就成环。
describe('parentChoicesOf · 父骨下拉候选', () => {
  const nodes = boneTreeOf(three());

  it('`upper` 的候选：有根，没有自己与子骨 fore', () => {
    const out = parentChoicesOf(nodes, 'upper');
    expect(out.parent).toBe('root');
    expect(out.options).toContain('');
    expect(out.options).toContain('root');
    expect(out.options).not.toContain('upper');
    expect(out.options).not.toContain('fore');
  });

  it('根骨的候选：当前值是根（null），后代全被剪掉——挂在子骨下面就成环了', () => {
    const out = parentChoicesOf(nodes, 'root');
    expect(out.parent).toBeNull();
    expect(out.options).toEqual(['']);
  });

  it('不在表里的骨：父当根，候选是全部（调用方本来就不该调，但不炸）', () => {
    expect(parentChoicesOf(nodes, 'nope')).toEqual({ parent: null, options: ['', 'root', 'upper', 'fore'] });
  });
});

describe('图层编辑走 figEdit', () => {
  it('layerAdd 返回新层 id；旧部件补第一层；过 schema', () => {
    const out = editBoneOf(three(), { k: 'layerAdd', name: '顶层' });
    expect(out?.bone).toBe('layer2');
    const after = asFig(out!.proto);
    expect(after.layers?.map((item) => item.id)).toEqual(['layer1', 'layer2']);
    expect(after.parts[0]!.layer).toBe('layer1');
  });

  it('最后一层删不掉：纯函数抛，不写半份', () => {
    const doc = asFig(three());
    expect(() => editBoneOf(doc, { k: 'layerDelete', layer: 'layer1' })).toThrow('至少保留一层');
  });
});
