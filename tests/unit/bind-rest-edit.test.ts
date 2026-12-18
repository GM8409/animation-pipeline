// 2026-12-17 · 画布六项修复：对象/编辑态改静息骨只动骨架，绑定实例世界几何保持（draw 口径）。
//
// draw `interact/objectDrag.js:139`：对象态拖骨树只改骨架，已绑定实例不动；
// `rig/bone.js:211-261`：编辑·骨拖末端改 len/ang + 同步直接子骨，拖起点根骨移位 / 子骨改父骨末端。
import { describe, expect, it } from 'vitest';
import { PrototypeSchema } from '../../contract/schema/index';
import type { Prototype } from '../../contract/schema/prototype';
import { bindPartOf, dragOriginOf, dragTipOf } from '../../runtime/interpreters/fig-struct';
import { figEdit, measureFig } from '../../runtime/interpreters/fig';
import { partPointsInSpaceOf, skinFramesOf } from '../../runtime/interpreters/fig-skin';

type FigProto = Extract<Prototype, { engine: 'fig' }>;

const proto = (input: unknown): FigProto => {
  const result = PrototypeSchema.safeParse(input);
  if (!result.success) throw new Error(JSON.stringify(result.error.issues));
  return result.data as FigProto;
};

const rigProto = (): FigProto =>
  proto({
    kind: 'rest-edit',
    engine: 'fig',
    layers: [{ id: 'layer1', name: '图层 1' }],
    unit: 1,
    bones: [
      { id: 'a', parent: null, x: 0, y: 0, ang: 10, len: 100 },
      { id: 'b', parent: 'a', x: 100, y: 0, ang: 35, len: 60 },
    ],
    parts: [
      { id: 'free', box: { x: -10, y: -10, w: 20, h: 20 }, paint: { type: 'shape', fill: '#111' } },
      { id: 'bound', bone: 'b', box: { x: 5, y: -8, w: 24, h: 16 }, rot: 12, paint: { type: 'shape', fill: '#222' } },
    ],
  });

function cornersOfPart(p: FigProto, id: string): [number, number][] {
  const part = p.parts.find((item) => item.id === id);
  if (part === undefined) throw new Error(`missing part ${id}`);
  // 取画布实际渲染用的静息世界点（骨帧 rest → now 已算进去），而不是再叠一次静息骨帧。
  return partPointsInSpaceOf(part, skinFramesOf(p, {}), p.unit ?? 1).map(([x, y]) => [x, y]);
}

function expectWorldSame(before: FigProto, after: FigProto, ids: readonly string[] = ['free', 'bound']): void {
  for (const id of ids) {
    const c0 = cornersOfPart(before, id);
    const c1 = cornersOfPart(after, id);
    for (let i = 0; i < c0.length; i += 1) {
      expect(c1[i]![0]).toBeCloseTo(c0[i]![0], 3);
      expect(c1[i]![1]).toBeCloseTo(c0[i]![1], 3);
    }
  }
}

describe('静息骨编辑不带走绑定实例（draw：对象态/编辑态只动骨架）', () => {
  it('对象态骨树相似变换（平移+旋转+缩放）：绑定实例四角不动，骨架确实动了', () => {
    const before = rigProto();
    const after = figEdit(before, {
      k: 'rig',
      bones: ['b'],
      sim: { origin: [0, 0], dx: 20, dy: -15, scale: 1.3, angle: 35 },
    }).proto;
    expectWorldSame(before, after);
    expect(after.bones.find((item) => item.id === 'a')!.x).not.toBe(before.bones[0]!.x);
    expect(after.bones.find((item) => item.id === 'b')!.len).not.toBe(before.bones[1]!.len);
    // 姿态仍能带动绑定件：改静息骨不是在"解绑"。
    expect(measureFig(after, { b: 30 })).not.toEqual(measureFig(after, {}));
  });

  it('编辑·骨改静息角 / 改骨长 / 拖末端：绑定实例四角不动', () => {
    const before = rigProto();
    const angled = figEdit(before, { k: 'ang', bone: 'b', ang: 80 }).proto;
    expectWorldSame(before, angled);
    expect(angled.bones.find((item) => item.id === 'b')!.ang).toBe(80);

    const longer = figEdit(before, { k: 'len', bone: 'a', len: 150 }).proto;
    expectWorldSame(before, longer);
    expect(longer.bones.find((item) => item.id === 'b')!.x).toBeCloseTo(150, 4);

    const tipped = figEdit(before, { k: 'end', bone: 'a', worldAng: 25, len: 130 }).proto;
    expectWorldSame(before, tipped);
    expect(tipped.bones.find((item) => item.id === 'a')!.len).toBe(130);
    expect(tipped.bones.find((item) => item.id === 'b')!.x).toBeCloseTo(130, 4);
  });

  it('拖根骨起点：根骨移位、子骨随动，绑定实例四角不动', () => {
    const before = rigProto();
    const out = dragOriginOf(before, 'a', 20, -10);
    expectWorldSame(before, out.proto);
    expect(out.proto.bones.find((item) => item.id === 'a')!.x).toBeCloseTo(20, 4);
    expect(out.proto.bones.find((item) => item.id === 'a')!.y).toBeCloseTo(-10, 4);
    // 子骨相对偏移没变（跟着父骨搬走）
    expect(out.proto.bones.find((item) => item.id === 'b')!.x).toBeCloseTo(100, 4);
  });

  it('拖子骨起点：父骨末端被拖到指针处，子骨贴回父骨新末端，绑定实例四角不动', () => {
    const before = rigProto();
    const out = dragOriginOf(before, 'b', 130, 40);
    expectWorldSame(before, out.proto);
    const a = out.proto.bones.find((item) => item.id === 'a')!;
    const b = out.proto.bones.find((item) => item.id === 'b')!;
    expect(a.len).toBeCloseTo(Math.hypot(130, 40), 3);
    expect(a.ang).toBeCloseTo((Math.atan2(40, 130) * 180) / Math.PI, 3);
    expect(b.x).toBeCloseTo(a.len, 4);
    expect(b.y).toBe(0);
  });

  it('dragTipOf 直接调用同样保持世界几何与子骨同步', () => {
    const before = rigProto();
    const out = dragTipOf(before, 'a', 60, 140, undefined);
    expectWorldSame(before, out.proto);
    expect(out.proto.bones.find((item) => item.id === 'b')!.x).toBeCloseTo(140, 4);
  });

  it('解绑后改静息骨：无骨实例不动，也不会被二次换算', () => {
    const before = rigProto();
    const unbound = bindPartOf(before, 'bound', null).proto;
    const after = figEdit(unbound, { k: 'ang', bone: 'a', ang: 45 }).proto;
    expectWorldSame(unbound, after);
  });
});