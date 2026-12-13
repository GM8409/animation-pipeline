// 对象态骨树变换：平移只改根骨的局部偏移，子骨因"相对父"自然跟随；
// 旋转只加根骨角；缩放同时改 len 与 wtR。未选中的兄弟骨一根不动。
import { describe, expect, it } from 'vitest';
import { PrototypeSchema } from '../../contract/schema/index';
import type { Prototype } from '../../contract/schema/prototype';
import { figEdit } from '../../runtime/interpreters/fig';
import { boneScopeOf, rigTransformOf } from '../../runtime/interpreters/fig-rig';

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

  it('平移子骨 b：换算到父局部（父角 0），兄弟 c 不动', () => {
    const out = rigTransformOf(rig(), ['b'], sim({ dx: 10, dy: 5 }));
    expect(out.bones[1]).toMatchObject({ x: 110, y: 5, ang: 45, len: 60 });
    expect(out.bones[0]).toEqual(rig().bones[0]);
    expect(out.bones[2]).toEqual(rig().bones[2]);
  });

  it('绕原点转 90°：根骨 ang + 90，子骨相对偏移与相对角保持（随父转）', () => {
    const out = rigTransformOf(rig(), ['a'], sim({ angle: 90 }));
    expect(out.bones[0]).toMatchObject({ x: 0, y: 0, ang: 90, len: 100 });
    expect(out.bones[1]).toMatchObject({ x: 100, y: 0, ang: 45 });
    expect(out.bones[2]).toMatchObject({ x: 0, y: 100, ang: -30 });
  });

  it('缩放 2 倍：len / 相对偏移 / wtR 一起缩，兄弟支不选就不动', () => {
    const out = rigTransformOf(rig(), ['a'], sim({ scale: 2 }));
    expect(out.bones[0]).toMatchObject({ len: 200, wtR: 10 });
    expect(out.bones[1]).toMatchObject({ x: 200, len: 120 });
    expect(out.bones[2]).toMatchObject({ y: 200, len: 80 });
    const onlyB = rigTransformOf(rig(), ['b'], sim({ scale: 2 }));
    expect(onlyB.bones[0]).toEqual(rig().bones[0]);
    expect(onlyB.bones[1]).toMatchObject({ len: 120 });
    expect(onlyB.bones[2]).toEqual(rig().bones[2]);
  });

  it('选中子树会展开到后代；`figEdit({k:\'rig\'})` 走同一入口', () => {
    expect(boneScopeOf(rig(), ['a'])).toEqual(['a', 'b', 'c']);
    expect(boneScopeOf(rig(), ['b'])).toEqual(['b']);
    const out = figEdit(rig(), { k: 'rig', bones: ['a'], sim: sim({ dx: 10 }) });
    expect(out.bone).toBe('a');
    expect(out.proto.bones[0]?.x).toBe(10);
  });
});
