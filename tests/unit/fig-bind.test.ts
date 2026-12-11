// B8b · 绑定作用域对齐 draw 的测试原文
//
// 抄自 `E:\github\anim\tests\studio\test_skeleton.py`：
//   · `test_pose_deforms_bound_instance_and_unbind_restores`：绑着就变形，解绑回静息
//   · `test_bound_instance_shows_binding_in_inspector`：绑定是实例的可见事实（这里验数值面）
// 抄自 `E:\github\anim\tests\node\test_rig.js`：
//   · `basic` 的链式传递：父骨摆姿态，子骨的世界位置跟着变——`binds` 不参与骨链解算
//
// 守的是一件事：**骨有姿态 ≠ 这块几何跟**。`binds` 管"挂在哪根骨上"，不管"哪根骨的姿态算不算"。
import { describe, expect, it } from 'vitest';
import { ClipSchema, ProjectSchema, PrototypeSchema } from '../../contract/schema/index';
import type { Prototype } from '../../contract/schema/prototype';
import { measureFig } from '../../runtime/interpreters/fig';
import { buildStage, frameAt } from '../../runtime/render';

const proto = (input: unknown): Prototype => {
  const result = PrototypeSchema.safeParse(input);
  if (!result.success) throw new Error(JSON.stringify(result.error.issues));
  return result.data;
};

/** a(0,0,len 1) → b(parent a, x 1, len 1)，unit 10：两根 10px 的直臂。 */
type FigProto = Extract<Prototype, { engine: 'fig' }>;

const chain = (): FigProto => {
  const p = proto({
    kind: 'chain',
    engine: 'fig',
    unit: 10,
    bones: [
      { id: 'a', parent: null, x: 0, y: 0, ang: 0, len: 1 },
      { id: 'b', parent: 'a', x: 1, y: 0, ang: 0, len: 1 },
    ],
    parts: [
      { id: 'pa', bone: 'a', box: { x: 0, y: -0.1, w: 1, h: 0.2 }, paint: { type: 'shape', fill: '#111' } },
      { id: 'pb', bone: 'b', box: { x: 0, y: -0.1, w: 1, h: 0.2 }, paint: { type: 'shape', fill: '#222' } },
    ],
  });
  if (p.engine !== 'fig') throw new Error('chain 不是 fig');
  return p;
};

describe('绑定作用域（test_skeleton.py · pose_deforms_bound_instance_and_unbind_restores）', () => {
  const rest = (): { x: number; y: number; w: number; h: number } => measureFig(chain(), {});

  it('绑着就变形：binds 全给、b 摆 90°，盒子高出一截', () => {
    const p = chain();
    const before = measureFig(p, {});
    const after = measureFig(p, { b: 90 }, ['a', 'b']);
    expect(after.h).toBeGreaterThan(before.h + 5);
  });

  it('解绑回原样：binds 空数组时，同一份姿态一点作用都没有', () => {
    const p = chain();
    // 解绑 = 停在静息帧（部件还在它该在的地方），不是被甩回实例原点
    expect(measureFig(p, { b: 90 }, [])).toEqual(rest());
    expect(measureFig(p, { a: 90, b: 90 }, [])).toEqual(rest());
    expect(measureFig(p, { b: 90 }, [])).not.toEqual(measureFig(p, { b: 90 }, ['a', 'b']));
  });

  it('只绑 b、给 a 摆姿态：pb 仍被父骨带走（binds 不参与骨链解算）', () => {
    const p = chain();
    const free = measureFig(p, { a: 90 }, ['b']);
    // a 转 90° 后整条链竖起来：盒子高度变成 20px 量级
    expect(free.h).toBeGreaterThan(measureFig(p, {}).h + 5);
  });

  it('只绑 a、给 b 摆姿态：b 的姿态对任何部件都不生效', () => {
    const p = chain();
    expect(measureFig(p, { b: 90 }, ['a'])).toEqual(rest());
  });

  it('不传 binds 时按 part.bone 全绑（原型自身量尺寸的用法）', () => {
    const p = chain();
    expect(measureFig(p, { b: 90 })).toEqual(measureFig(p, { b: 90 }, ['a', 'b']));
  });
});

describe('数据层缺省不绑（appear.params.binds）', () => {
  const stageOf = async (binds?: string[]) => {
    const project = ProjectSchema.parse({
      version: 1,
      id: 'p',
      title: 't',
      clips: [{ clip: 'c', file: 'clips/c.json' }],
      output: { w: 1920, h: 1080 },
      framing: { aspect: 1.7777777777777777, lock: true },
      background: '#000000',
      prototypes: ['prototypes/chain/proto.json'],
    });
    const params: Record<string, unknown> = { proto: 'chain', x: 0, y: 0 };
    if (binds !== undefined) params.binds = binds;
    const clip = ClipSchema.parse({
      id: 'c',
      duration: 2,
      entry: [],
      exit: { kind: 'cut' },
      cam: { keys: [{ at: 0, rect: { x: -960, y: -540, w: 1920, h: 1080 } }] },
      behaviors: [
        { bid: 'b1', id: 'A', action: 'appear', at: 0, dur: 0.1, params },
        { bid: 'b2', id: 'A', action: 'pose:b', at: 0.2, dur: 0.2, params: { deg: 90 } },
      ],
    });
    return buildStage(project, [clip], [chain()]);
  };

  it('appear 不写 binds：实例 binds 为空、盒子停在静息（旧工程会这样静默不绑）', async () => {
    const stage = await stageOf();
    const view = frameAt(stage, 1, { edit: true }).instances.find((item) => item.id === 'A')!;
    expect(view.binds).toEqual([]);
    expect(view.structure).toEqual({ b: 90 });
    // at=(0,0)，所以世界盒就是静息局部盒
    expect(view.box).toEqual(measureFig(chain(), {}));
  });

  it('appear 写了 binds：同一份 pose 把盒子撑高', async () => {
    const stage = await stageOf(['a', 'b']);
    const view = frameAt(stage, 1, { edit: true }).instances.find((item) => item.id === 'A')!;
    expect(view.binds).toEqual(['a', 'b']);
    expect(view.box.h).toBeGreaterThan(measureFig(chain(), {}).h + 5);
  });
});
