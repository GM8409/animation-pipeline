// B8a · 骨架两件事对齐 draw 的测试原文（不是文档转述）
//
// 抄自 `E:\github\anim\tests\node\test_rig.js`：
//   · 'basic'：骨链的挂点位置（我们用骨段端点代替 socket：同一份变换链）
//   · 'limit'：`limit:[0,30]` 下 90→30、-90→0、12→12
// 抄自 `E:\github\anim\tests\studio\test_skeleton.py`：
//   · `test_empty_rig_stays_empty_until_explicit_root_creation`：空骨就是空，不自动补根骨
//
// 这三条一起守的是"骨不是素材的私产"：无骨原型能画（部件落实例局部），有骨原型吃 limit，
// 两种都在同一个 `fig` 引擎里，不靠两套代码。
import { describe, expect, it } from 'vitest';
import { PrototypeSchema } from '../../contract/schema/index';
import type { Prototype } from '../../contract/schema/prototype';
import { boneSticksOf } from '../../runtime/bones';
import { buildStage, frameAt } from '../../runtime/render';
import { ClipSchema, ProjectSchema } from '../../contract/schema/index';

const proto = (input: unknown): Prototype => {
  const result = PrototypeSchema.safeParse(input);
  if (!result.success) throw new Error(JSON.stringify(result.error.issues));
  return result.data;
};

const endOf = (p: Prototype, id: string, pose: Record<string, number>): { x: number; y: number } => {
  const stick = boneSticksOf(p, pose).find((item) => item.id === id);
  if (stick === undefined) throw new Error(`没有骨 ${id}`);
  return { x: stick.x2, y: stick.y2 };
};

describe('骨链（test_rig.js · basic）', () => {
  const basic = (): Prototype =>
    proto({
      kind: 'arm',
      engine: 'fig',
      unit: 10,
      bones: [
        { id: 'a', parent: null, x: 0, y: 0, ang: 0, len: 1 },
        { id: 'b', parent: 'a', x: 1, y: 0, ang: 0, len: 1 },
      ],
      parts: [{ id: 'p', bone: 'b', box: { x: 0, y: 0, w: 1, h: 1 }, paint: { type: 'shape', fill: '#fff' } }],
    });

  it('静止：b 从 a 的末端起，沿 x 轴走 1 个单位（世界 10px）', () => {
    const p = basic();
    const b = boneSticksOf(p, {}).find((item) => item.id === 'b')!;
    // unit=10：a 长 1 → 世界 10；b 起点 (10,0)、终点 (20,0)
    expect(b.x1).toBeCloseTo(10, 6);
    expect(b.x2).toBeCloseTo(20, 6);
    // draw 的 socket tip at [0.5,0] 落在 (1.5, 0) → 世界 (15, 0)：就是我们 b 的中点
    expect((b.x1 + b.x2) / 2).toBeCloseTo(15, 6);
    expect((b.y1 + b.y2) / 2).toBeCloseTo(0, 6);
  });

  it('root 转 90°：b 跟着转到 y 轴，tip 到 (0, 15)（世界）', () => {
    const p = basic();
    const b = boneSticksOf(p, { a: 90 }).find((item) => item.id === 'b')!;
    expect(b.x1).toBeCloseTo(0, 6);
    expect(b.y1).toBeCloseTo(10, 6);
    expect(b.x2).toBeCloseTo(0, 6);
    expect(b.y2).toBeCloseTo(20, 6);
    expect((b.x1 + b.x2) / 2).toBeCloseTo(0, 6);
    expect((b.y1 + b.y2) / 2).toBeCloseTo(15, 6);
  });
});

describe('角度限制（test_rig.js · limit）', () => {
  const limited = (): Prototype =>
    proto({
      kind: 'arm',
      engine: 'fig',
      bones: [{ id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 1, limit: [0, 30] }],
      parts: [{ id: 'p', bone: 'root', box: { x: 0, y: 0, w: 0.2, h: 0.2 }, paint: { type: 'shape', fill: '#fff' } }],
    });

  it('姿态 90° 被夹到上限 30°', () => {
    const end = endOf(limited(), 'root', { root: 90 });
    expect(end.x).toBeCloseTo(Math.cos((30 * Math.PI) / 180), 6);
    expect(end.y).toBeCloseTo(Math.sin((30 * Math.PI) / 180), 6);
  });

  it('姿态 -90° 被夹到下限 0°；12° 原样通过', () => {
    expect(endOf(limited(), 'root', { root: -90 })).toMatchObject({ x: expect.closeTo(1, 6), y: expect.closeTo(0, 6) });
    const mid = endOf(limited(), 'root', { root: 12 });
    expect(mid.y).toBeCloseTo(Math.sin((12 * Math.PI) / 180), 6);
  });
});

describe('空骨架（test_skeleton.py · 空 rig 保持空）', () => {
  const bare = (): Prototype =>
    proto({
      kind: 'card',
      engine: 'fig',
      unit: 1,
      bones: [],
      parts: [{ id: 'body', box: { x: 0, y: 0, w: 320, h: 200 }, paint: { type: 'shape', fill: '#fff' } }],
    });

  it('允许 0 根骨：骨链为空，不自动补一根 root', () => {
    const p = bare();
    expect(p.engine === 'fig' ? (p.bones ?? []).length : -1).toBe(0);
    expect(boneSticksOf(p, {})).toEqual([]);
  });

  it('无骨部件按实例局部画：盒子就是 part.box，实例原地不动', async () => {
    const project = ProjectSchema.parse({
      version: 1,
      id: 'p',
      title: 't',
      clips: [{ clip: 'c', file: 'clips/c.json' }],
      output: { w: 1920, h: 1080 },
      framing: { aspect: 1.7777777777777777, lock: true },
      background: '#000000',
      prototypes: ['prototypes/card/proto.json'],
    });
    const clip = ClipSchema.parse({
      id: 'c',
      duration: 2,
      entry: [],
      exit: { kind: 'cut' },
      cam: { keys: [{ at: 0, rect: { x: -960, y: -540, w: 1920, h: 1080 } }] },
      behaviors: [{ bid: 'b1', id: 'A', action: 'appear', at: 0, dur: 0.1, params: { proto: 'card', x: 0, y: 0 } }],
    });
    const stage = await buildStage(project, [clip], [bare()]);
    const view = frameAt(stage, 1, { edit: true }).instances.find((item) => item.id === 'A')!;
    // 无骨：盒子的原点就是 part.box 的原点（实例局部），没有被任何骨平移
    expect(view.box).toMatchObject({ x: 0, y: 0, w: 320, h: 200 });
    expect(view.at).toMatchObject({ x: 0, y: 0 });
    // 没有骨可驱动：structure 空，位置只有 appear 给的那一份
    expect(view.structure).toEqual({});
  });
});
