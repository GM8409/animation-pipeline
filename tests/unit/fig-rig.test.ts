// 对象态骨树变换：作用域是选中骨所在的整棵树（draw 的 `selectedBoneTreeIds`）。
// 平移只改根骨的局部偏移，子骨因"相对父"自然跟随；旋转只加根骨角；缩放同时改 len 与 wtR。
// 其他根骨所在的另一棵树一根不动。
import { describe, expect, it } from 'vitest';
import { PrototypeSchema } from '../../contract/schema/index';
import type { Prototype } from '../../contract/schema/prototype';
import { figEdit } from '../../runtime/interpreters/fig';
import { boneScopeOf, rigTransformOf } from '../../runtime/interpreters/fig-rig';
import { DEG, framesOf } from '../../runtime/interpreters/fig-frames.ts';

type FigProto = Extract<Prototype, { engine: 'fig' }>;

const proto = (input: unknown): FigProto => {
  const result = PrototypeSchema.safeParse(input);
  if (!result.success) throw new Error(JSON.stringify(result.error.issues));
  return result.data as FigProto;
};

const rig = (): FigProto =>
  proto({
    kind: 'rig3',
    engine: 'fig',
    layers: [{ id: 'layer1', name: '图层 1' }],
    unit: 1,
    bones: [
      { id: 'a', parent: null, x: 0, y: 0, ang: 0, len: 100, wtR: 5 },
      { id: 'b', parent: 'a', x: 100, y: 0, ang: 45, len: 60 },
      { id: 'c', parent: 'a', x: 0, y: 100, ang: -30, len: 40 },
    ],
    parts: [],
  });

const sim = (patch: Partial<{ dx: number; dy: number; scale: number; angle: number }>) => ({
  origin: [0, 0] as const,
  dx: 0,
  dy: 0,
  scale: 1,
  angle: 0,
  ...patch,
});

describe('rigTransformOf：draw 的 bakeRigSimilarity', () => {
  it('平移根骨：只改 a 的 x/y，子骨相对字段一格不动（天然跟随）', () => {
    const out = rigTransformOf(rig(), ['a'], sim({ dx: 10, dy: 5 }));
    expect(out.bones[0]).toMatchObject({ x: 10, y: 5, ang: 0, len: 100, wtR: 5 });
    expect(out.bones[1]).toEqual(rig().bones[1]);
    expect(out.bones[2]).toEqual(rig().bones[2]);
  });

  it('平移子骨 b：整棵树一起走，父骨 a 跟着挪，b/c 的局部相对字段不动（天然跟随）', () => {
    const out = rigTransformOf(rig(), ['b'], sim({ dx: 10, dy: 5 }));
    expect(out.bones[0]).toMatchObject({ x: 10, y: 5, ang: 0, len: 100, wtR: 5 });
    expect(out.bones[1]).toMatchObject({ x: 100, y: 0, ang: 45, len: 60 });
    expect(out.bones[2]).toMatchObject({ x: 0, y: 100, ang: -30, len: 40 });
  });

  it('绕原点转 90°：根骨 ang + 90，子骨相对偏移与相对角保持（随父转）', () => {
    const out = rigTransformOf(rig(), ['a'], sim({ angle: 90 }));
    expect(out.bones[0]).toMatchObject({ x: 0, y: 0, ang: 90, len: 100 });
    expect(out.bones[1]).toMatchObject({ x: 100, y: 0, ang: 45 });
    expect(out.bones[2]).toMatchObject({ x: 0, y: 100, ang: -30 });
  });

  it('缩放 2 倍：len / 相对偏移 / wtR 一起缩；选子骨 b 时整棵树一起缩', () => {
    const out = rigTransformOf(rig(), ['a'], sim({ scale: 2 }));
    expect(out.bones[0]).toMatchObject({ len: 200, wtR: 10 });
    expect(out.bones[1]).toMatchObject({ x: 200, len: 120 });
    expect(out.bones[2]).toMatchObject({ y: 200, len: 80 });
    const onlyB = rigTransformOf(rig(), ['b'], sim({ scale: 2 }));
    expect(onlyB.bones[0]).toMatchObject({ len: 200, wtR: 10 });
    expect(onlyB.bones[1]).toMatchObject({ x: 200, len: 120 });
    expect(onlyB.bones[2]).toMatchObject({ y: 200, len: 80 });
  });

  it('作用域取选中骨所在的整棵树（沿 parent 走到根，再收全部后代）；`figEdit({k:\'rig\'})` 走同一入口', () => {
    expect(boneScopeOf(rig(), ['a'])).toEqual(['a', 'b', 'c']);
    expect(boneScopeOf(rig(), ['b'])).toEqual(['a', 'b', 'c']);
    expect(boneScopeOf(rig(), ['c'])).toEqual(['a', 'b', 'c']);
    const out = figEdit(rig(), { k: 'rig', bones: ['a'], sim: sim({ dx: 10 }) });
    expect(out.bone).toBe('a');
    expect(out.proto.bones[0]?.x).toBe(10);
  });

  it('回归：选中子骨 b 平移/旋转/缩放，根骨 a 与兄弟骨 c 一起变，b 的关节仍在 a 的末端', () => {
    const unit = rig().unit ?? 1;
    // 由输出骨的静息帧反推 a 的末端世界坐标，b 的关节（帧原点）应当落在这里。
    const aTip = (out: FigProto) => {
      const frames = framesOf(out, undefined);
      const a = out.bones.find((bone) => bone.id === 'a')!;
      const f = frames.get('a')!;
      const rad = f.ang * DEG;
      return [f.x + Math.cos(rad) * a.len * unit, f.y + Math.sin(rad) * a.len * unit] as const;
    };
    const expectJointOnTip = (out: FigProto) => {
      const frames = framesOf(out, undefined);
      const bf = frames.get('b')!;
      const [tx, ty] = aTip(out);
      expect(bf.x).toBeCloseTo(tx, 4);
      expect(bf.y).toBeCloseTo(ty, 4);
    };

    // 平移：a/c 的世界位置一起走，b 的关节贴住 a 末端。
    const moved = rigTransformOf(rig(), ['b'], sim({ dx: 10, dy: 5 }));
    const movedFrames = framesOf(moved, undefined);
    expect(movedFrames.get('a')).toMatchObject({ x: 10, y: 5, ang: 0 });
    expect(movedFrames.get('c')).toMatchObject({ x: 10, y: 105, ang: -30 });
    expectJointOnTip(moved);

    // 绕原点转 90°：a/c 一起转，b 的关节仍贴 a 末端。
    const spun = rigTransformOf(rig(), ['b'], sim({ angle: 90 }));
    const spunFrames = framesOf(spun, undefined);
    expect(spunFrames.get('a')).toMatchObject({ x: 0, y: 0, ang: 90 });
    const sc = spunFrames.get('c')!;
    expect(sc.x).toBeCloseTo(-100, 4);
    expect(sc.y).toBeCloseTo(0, 4);
    expect(sc.ang).toBeCloseTo(60, 4);
    expectJointOnTip(spun);

    // 缩放 2 倍：a/c 一起缩，b 的关节仍贴 a 末端。
    const grown = rigTransformOf(rig(), ['b'], sim({ scale: 2 }));
    const grownFrames = framesOf(grown, undefined);
    expect(grownFrames.get('a')).toMatchObject({ x: 0, y: 0, ang: 0 });
    expect(grownFrames.get('c')).toMatchObject({ x: 0, y: 200, ang: -30 });
    expectJointOnTip(grown);
  });

  it('回归：接末端的判据对齐 draw（容差 5e-4），round4 尾差不让子骨掉队', () => {
    // 整树缩放后父骨 len 与子骨 x 各 round4 一次，可能差出 1e-4 量级的尾差；
    // draw 的 syncConnectedChildren 用 5e-4 容差认出"仍接着"，改父骨长时子骨继续跟随。
    const base = rig();
    const nearTip = proto({
      ...base,
      bones: base.bones.map((bone) => (bone.id === 'b' ? { ...bone, x: 100.0003, y: 0.0002 } : bone)),
    });
    const longer = figEdit(nearTip, { k: 'len', bone: 'a', len: 130 }).proto;
    expect(longer.bones.find((bone) => bone.id === 'b')).toMatchObject({ x: 130, y: 0 });
    // 离末端太远（超过 5e-4）的骨不跟：它本来就不是"接在末端"。
    const mid = proto({
      ...base,
      bones: base.bones.map((bone) => (bone.id === 'b' ? { ...bone, x: 100.01, y: 0 } : bone)),
    });
    const kept = figEdit(mid, { k: 'len', bone: 'a', len: 130 }).proto;
    expect(kept.bones.find((bone) => bone.id === 'b')?.x).toBe(100.01);
  });
});
