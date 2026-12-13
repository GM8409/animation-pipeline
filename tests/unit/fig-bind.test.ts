// B8b · 绑定作用域对齐 draw 的测试原文（2026-12-12 重写：绑定只剩素材侧）
//
// 抄自 `E:\github\anim\tests\studio\test_skeleton.py`：
//   · `test_pose_deforms_bound_instance_and_unbind_restores`：绑着就变形，解绑回静息
// 抄自 `E:\github\anim\tests\node\test_rig.js`：
//   · `basic` 的链式传递：父骨摆姿态，子骨的世界位置跟着变——绑定不参与骨链解算
//
// 守的是一件事：**骨有姿态 ≠ 这块几何跟**。跟不跟由**素材**说（`part.bone`，draw 的
// `shape.binds`），不由实例说——剪辑侧不出现骨名（用户第 4 次讲的职责线）。
import { describe, expect, it } from 'vitest';
import { ClipSchema, ProjectSchema, PrototypeSchema } from '../../contract/schema/index';
import { AppearParamsSchema } from '../../contract/schema/verbs';
import type { Prototype } from '../../contract/schema/prototype';
import { measureFig } from '../../runtime/interpreters/fig';
import { boneDiagOf, unbindBonesOf } from '../../runtime/interpreters/fig-bind';
import { buildStage, frameAt } from '../../runtime/render';

/** a(0,0,len 1) → b(parent a, x 1, len 1)，unit 10：两根 10px 的直臂。 */
type FigProto = Extract<Prototype, { engine: 'fig' }>;

const proto = (input: unknown): FigProto => {
  const result = PrototypeSchema.safeParse(input);
  if (!result.success) throw new Error(JSON.stringify(result.error.issues));
  return result.data as FigProto;
};

/** a(0,0,len 1) → b(parent a, x 1, len 1)，unit 10：两根 10px 的直臂。 */
const chain = (): FigProto =>
  proto({
    kind: 'chain',
    engine: 'fig',
    layers: [{ id: 'layer1', name: '图层 1' }],
    unit: 10,
    bones: [
      { id: 'a', parent: null, x: 0, y: 0, ang: 0, len: 1 },
      { id: 'b', parent: 'a', x: 1, y: 0, ang: 0, len: 1 },
    ],
    parts: [
      { id: 'pa', bone: 'a', box: { x: 0, y: -0.1, w: 1, h: 0.2 }, paint: { type: 'shape', fill: '#111' } },
      { id: 'pb', bone: 'b', box: { x: 0, y: -0.1, w: 1, h: 0.2 }, paint: { type: 'shape', fill: '#222' } },
      // 无骨部件：按实例局部画，任何姿态都动不了它（draw 的 `binds: null`）。
      { id: 'pc', box: { x: 0, y: 0.4, w: 0.5, h: 0.2 }, paint: { type: 'shape', fill: '#333' } },
    ],
  });

describe('绑定是素材事实：挂在哪根骨就跟着哪根骨的姿态', () => {
  it('绑着就变形：b 摆 90°，盒子高出一截', () => {
    const p = chain();
    const onlyB = proto({ ...p, parts: p.parts.filter((part) => part.id === 'pb') });
    expect(measureFig(onlyB, { b: 90 }).h).toBeGreaterThan(measureFig(onlyB, {}).h + 5);
  });

  it('没绑骨的部件不动：同一份姿态对它一点作用都没有', () => {
    const p = chain();
    const only = proto({ ...p, parts: p.parts.filter((part) => part.id === 'pc') });
    expect(measureFig(only, { a: 90, b: 90 })).toEqual(measureFig(only, {}));
  });

  it('链式传递：只给 a 摆姿态，b 上的部件照样被父骨带走（绑定不参与骨链解算）', () => {
    const p = chain();
    const onlyB = proto({ ...p, parts: p.parts.filter((part) => part.id === 'pb') });
    // a 转 90° 后整条链竖起来：盒子高度变成 20px 量级
    expect(measureFig(onlyB, { a: 90 }).h).toBeGreaterThan(measureFig(onlyB, {}).h + 5);
  });
});

describe('解绑：有选中骨只断这些骨，没选骨才整件解绑', () => {
  const multi = (): FigProto => {
    const p = chain();
    return proto({
      ...p,
      parts: p.parts.map((part) => (part.id !== 'pa' ? part : {
        ...part,
        binds: ['a', 'b'],
        paint: { type: 'shape', points: [[0, -0.1], [1, -0.1], [1, 0.1], [0, 0.1]], faces: [{ loop: [0, 1, 2, 3] }] },
        wts: [
          [{ bone: 'a', w: 0.75 }, { bone: 'b', w: 0.25 }],
          [{ bone: 'a', w: 0.75 }, { bone: 'b', w: 0.25 }],
          [{ bone: 'a', w: 0.75 }, { bone: 'b', w: 0.25 }],
          [{ bone: 'a', w: 0.75 }, { bone: 'b', w: 0.25 }],
        ],
      })),
    });
  };

  it('只断选中的 b：binds 留 a，权重归一，基准骨不动', () => {
    const out = unbindBonesOf(multi(), ['pa'], ['b']).proto;
    const part = out.parts.find((item) => item.id === 'pa')!;
    expect(part.bone).toBe('a');
    expect(part.binds).toEqual(['a']);
    expect(part.wts).toEqual([
      [{ bone: 'a', w: 1 }], [{ bone: 'a', w: 1 }], [{ bone: 'a', w: 1 }], [{ bone: 'a', w: 1 }],
    ]);
  });

  it('没选骨：整件解绑，binds / wts 都不留，基准骨也摘掉', () => {
    const out = unbindBonesOf(multi(), ['pa'], []).proto;
    const part = out.parts.find((item) => item.id === 'pa')!;
    expect(part.bone).toBeUndefined();
    expect(part.binds).toBeUndefined();
    expect(part.wts).toBeUndefined();
  });

  it('骨和实例没有关系时整批拒绝，不写半份', () => {
    expect(() => unbindBonesOf(chain(), ['pa'], ['b'])).toThrow('没有可解绑的');
  });
});

describe('数据层：`appear.params.binds` 不再存在（schema 直接拒）', () => {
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

  const clipOf = (params: Record<string, unknown>) =>
    ClipSchema.parse({
      id: 'c',
      duration: 2,
      entry: [],
      exit: { kind: 'cut' },
      channels: [{ id: 'cam', channel: 'cam', blocks: [{ bid: 'k0', at: 0, rect: { x: -960, y: -540, w: 1920, h: 1080 } }] }],
      behaviors: [
        { bid: 'b1', id: 'A', action: 'appear', at: 0, dur: 0.1, params },
        { bid: 'b2', id: 'A', action: 'pose:b', at: 0.2, dur: 0.2, params: { deg: 90 } },
      ],
    });

  it('写了 binds 的 appear 参数过不了自己的 schema：剪辑侧不该知道骨名', () => {
    const bad = AppearParamsSchema.safeParse({ proto: 'chain', x: 0, y: 0, binds: ['a'] });
    expect(bad.success).toBe(false);
    expect(AppearParamsSchema.safeParse({ proto: 'chain', x: 0, y: 0 }).success).toBe(true);
  });

  it('实例只报素材给的姿态：盒子由素材的 `part.bone` 决定，实例上没有 binds 字段', async () => {
    const stage = await buildStage(project, [clipOf({ proto: 'chain', x: 0, y: 0 })], [chain()]);
    const view = frameAt(stage, 1, { edit: true }).instances.find((item) => item.id === 'A')!;
    expect(view.structure).toEqual({ b: 90 });
    expect('binds' in view).toBe(false);
    // at=(0,0)，所以世界盒就是姿态下的局部盒
    expect(view.box).toEqual(measureFig(chain(), { b: 90 }));
  });
});

describe('骨的只读诊断（draw 的 #boneDiag）', () => {
  const withParts = (): FigProto =>
    proto({
      kind: 'diag',
      engine: 'fig',
      unit: 1,
      bones: [{ id: 'a', parent: null, x: 0, y: 0, len: 100, ang: 0 }],
      layers: [{ id: 'l1', name: '图层 1' }],
      parts: [
        { id: 'p1', layer: 'l1', bone: 'a', box: { x: 0, y: 0, w: 10, h: 10 }, paint: { type: 'shape', points: [[0, 0], [10, 0], [10, 10]] } },
        { id: 'p2', layer: 'l1', binds: ['a'], box: { x: 0, y: 0, w: 10, h: 10 }, paint: { type: 'shape', points: [[0, 0], [10, 0], [10, 10]] } },
        { id: 'p3', layer: 'l1', box: { x: 0, y: 0, w: 10, h: 10 }, paint: { type: 'shape', points: [[0, 0], [10, 0], [10, 10]] } },
      ],
    });

  it('数挂在这根骨上的零件与点集，未绑的不算', () => {
    const diag = boneDiagOf(withParts(), 'a');
    expect(diag).toMatchObject({ id: 'a', parts: 2, points: 6 });
    expect(diag.text).toBe('a · 2 零件 · 6 点');
  });

  it('一根都没挂时是 0 零件 0 点，不抛', () => {
    expect(boneDiagOf(withParts(), 'nobody')).toMatchObject({ id: 'nobody', parts: 0, points: 0 });
  });
});

