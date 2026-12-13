// B5a · 三个动词（`morph` / `derive` / `point`）+ 让 `derive` 有来源的 `pose:<骨>`
//
// 这一批最容易变成假绿的地方：动词"覆盖了"但画面没变。所以每条都分两层验：
//   ① 求值：`InstanceState` 里的字段真的变了、`pending` 里没有它；
//   ② 画布：`structure` 进了 measure / draw args（进 hash），fig 的盒子跟着骨转角变。
// `point` 没有渲染面（arch-1.6：relation 归 B8），只验到 hash——**不假装画面上有东西**。
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Clip } from '../../contract/schema/clip';
import type { Project } from '../../contract/schema/project';
import type { Prototype } from '../../contract/schema/prototype';
import { ClipSchema, ProjectSchema, PrototypeSchema } from '../../contract/schema/index';
import { IMPLEMENTED_VERBS } from '../../contract/schema/verbs';
import { validate } from '../../contract/validate';
import { buildLedger } from '../../runtime/ledger';
import { evaluateAt } from '../../runtime/evaluate';
import { buildStage, frameAt } from '../../runtime/render';
import { conflictsOf } from '../../runtime/conflict';

const demo = <T>(relative: string, schema: Parameters<typeof validate<T>>[0], file: string): T => {
  const raw = JSON.parse(
    readFileSync(new URL(`../../projects/demo/${relative}`, import.meta.url), 'utf8'),
  ) as unknown;
  const result = validate(schema, raw, file);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.data;
};

const project = (): Project => demo<Project>('project.json', ProjectSchema, 'project.json');

/** 两骨样例（抄 `fig.test` 的 armProto）：`arm` 挂在 `root` 的 (100,0)，部件挂在 `arm` 上。 */
const armProto = (): Prototype => {
  const result = validate(
    PrototypeSchema,
    {
      kind: 'arm',
      engine: 'fig',
      layers: [{ id: 'layer1', name: '图层 1' }],
      bones: [
        { id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 },
        { id: 'arm', parent: 'root', x: 100, y: 0, ang: 0, len: 50 },
      ],
      parts: [{ id: 'hand', bone: 'arm', box: { x: 0, y: -10, w: 20, h: 20 }, paint: { type: 'shape' } }],
    },
    'prototypes/arm/proto.json',
  );
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.data;
};

const clipOf = (behaviors: unknown[]): Clip => {
  const result = validate(
    ClipSchema,
    {
      id: 'c1',
      duration: 3,
      entry: [],
      exit: { kind: 'cut' },
      channels: [{ id: 'cam', channel: 'cam', blocks: [{ bid: 'k0', at: 0, rect: { x: -960, y: -540, w: 1920, h: 1080 } }] }],
      behaviors,
    },
    'clips/c1.json',
  );
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.data;
};

const birth = (over: Record<string, unknown> = {}) => ({
  bid: 'b0',
  id: 'A',
  action: 'appear',
  at: 0,
  dur: 0.4,
  params: { proto: 'arm', x: 0, y: 0, w: 100, h: 100, ...over },
});

const stageOf = async (clip: Clip) => buildStage(project(), [clip], [armProto()]);

describe('schema · 三个动词的参数形状', () => {
  it('morph：只给 w 可以；w 与 h 都给也可以', () => {
    expect(IMPLEMENTED_VERBS.morph.safeParse({ to: { w: 200 } }).success).toBe(true);
    expect(IMPLEMENTED_VERBS.morph.safeParse({ to: { w: 200, h: 80 } }).success).toBe(true);
  });

  it('morph：to 里两个都不给就拒，报在 w 上（不是"整份对象不对"）', () => {
    const result = IMPLEMENTED_VERBS.morph.safeParse({ to: {} });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['to', 'w']);
  });

  it('morph：不收 r，也不收表外键（圆角是原型的事，B5 不做实例级）', () => {
    expect(IMPLEMENTED_VERBS.morph.safeParse({ to: { w: 1, r: 8 } }).success).toBe(false);
    expect(IMPLEMENTED_VERBS.morph.safeParse({ to: { w: 1 }, round: 2 }).success).toBe(false);
  });

  it('derive：from 与 to 不同骨通过；同一根骨拒，报在 to 上', () => {
    expect(IMPLEMENTED_VERBS.derive.safeParse({ from: 'root', to: 'arm' }).success).toBe(true);
    const same = IMPLEMENTED_VERBS.derive.safeParse({ from: 'root', to: 'root' });
    expect(same.success).toBe(false);
    expect(same.error?.issues[0]?.path).toEqual(['to']);
  });

  it('point：字符串与 {x,y} 都收；数字、缺 target、style 都拒', () => {
    expect(IMPLEMENTED_VERBS.point.safeParse({ target: 'B' }).success).toBe(true);
    expect(IMPLEMENTED_VERBS.point.safeParse({ target: { x: 1, y: 2 } }).success).toBe(true);
    expect(IMPLEMENTED_VERBS.point.safeParse({ target: 3 }).success).toBe(false);
    expect(IMPLEMENTED_VERBS.point.safeParse({}).success).toBe(false);
    expect(IMPLEMENTED_VERBS.point.safeParse({ target: 'B', style: 'arrow' }).success).toBe(false);
  });
});

describe('morph · 只改它点名的分量', () => {
  const clip = () =>
    clipOf([birth(), { bid: 'b1', id: 'A', action: 'morph', at: 1, dur: 1, params: { to: { w: 200 } } }]);

  it('中途插值；到点等于 to；没点名的 h 不动', () => {
    const ledger = buildLedger(clip());
    expect(evaluateAt(ledger, 0.5)[0]?.size).toEqual({ w: 100, h: 100 });
    expect(evaluateAt(ledger, 1.5)[0]?.size).toEqual({ w: 150, h: 100 });
    expect(evaluateAt(ledger, 2.5)[0]?.size).toEqual({ w: 200, h: 100 });
  });

  it('edit 视为已完成（D11）：t=0 就是目标尺寸', () => {
    const ledger = buildLedger(clip());
    expect(evaluateAt(ledger, 0, { edit: true })[0]?.size).toEqual({ w: 200, h: 100 });
  });

  it('进 pending 的是表外动词，不是它（三个都实现了）', () => {
    const ledger = buildLedger(clip());
    expect(ledger.pending).toEqual([]);
  });
});

describe('pose:<骨> · derive 的来源', () => {
  const posed = (deg: number, dur = 1) =>
    clipOf([
      birth(),
      { bid: 'b1', id: 'A', action: 'pose:root', at: 1, dur, params: { deg } },
    ]);

  it('写 structure[骨] 的增量度：中途插值、到点等于 deg', () => {
    const ledger = buildLedger(posed(90));
    expect(evaluateAt(ledger, 1.5)[0]?.structure).toEqual({ root: 45 });
    expect(evaluateAt(ledger, 2.5)[0]?.structure).toEqual({ root: 90 });
  });

  it('出口过 round4：0 → 0.3 的 1/3 是 0.1，不是 0.09999999999999999', () => {
    const ledger = buildLedger(posed(0.3, 3));
    // at=1、dur=3：t=2 才是 1/3 进度（t=1 时进度为 0，值就是 0）
    expect(evaluateAt(ledger, 2)[0]?.structure).toEqual({ root: 0.1 });
  });
});

describe('derive · 把来源骨的当前角度派给目标骨', () => {
  const clip = () =>
    clipOf([
      birth(),
      { bid: 'b1', id: 'A', action: 'pose:root', at: 0.5, dur: 0.5, params: { deg: 90 } },
      { bid: 'b2', id: 'A', action: 'derive', at: 1, dur: 1, params: { from: 'root', to: 'arm' } },
    ]);

  it('来源已经是 90：目标从 0 插到 90，来源自己不变', () => {
    const ledger = buildLedger(clip());
    // t=1 是 derive 的起点：进度 0，`arm` 这个键已经出现（值 0）——"派生开始了"必须在 hash 上看得见
    expect(evaluateAt(ledger, 1)[0]?.structure).toEqual({ root: 90, arm: 0 });
    expect(evaluateAt(ledger, 1.5)[0]?.structure).toEqual({ root: 90, arm: 45 });
    expect(evaluateAt(ledger, 2.5)[0]?.structure).toEqual({ root: 90, arm: 90 });
  });

  it('edit 视为已完成：到点之后直接到位，不再渐变', () => {
    const ledger = buildLedger(clip());
    // t=1 是 derive 起点、pose 已在 0.5-1.0 内做完：两项都"完成"
    expect(evaluateAt(ledger, 1, { edit: true })[0]?.structure).toEqual({ root: 90, arm: 90 });
    expect(evaluateAt(ledger, 2, { edit: true })[0]?.structure).toEqual({ root: 90, arm: 90 });
  });

  it('edit 不把未来的姿态提前：t=0 时 0.5 才开始的那块还没生效（B7e 的口径）', () => {
    const ledger = buildLedger(clip());
    expect(evaluateAt(ledger, 0, { edit: true })[0]?.structure).toEqual({});
  });
});

describe('point · 只进账本与 hash，没有渐变', () => {
  const clip = () =>
    clipOf([birth(), { bid: 'b1', id: 'A', action: 'point', at: 1, dur: 1, params: { target: 'B' } }]);

  it('at 之前 null，at 那一刻就是完整指向（不是"指向 0%"）', () => {
    const ledger = buildLedger(clip());
    expect(evaluateAt(ledger, 0.9)[0]?.relation).toBeNull();
    expect(evaluateAt(ledger, 1)[0]?.relation).toEqual({ target: 'B' });
    expect(evaluateAt(ledger, 1.5)[0]?.relation).toEqual({ target: 'B' });
  });

  it('世界点也行', () => {
    const ledger = buildLedger(
      clipOf([
        birth(),
        { bid: 'b1', id: 'A', action: 'point', at: 1, dur: 1, params: { target: { x: 10, y: -20 } } },
      ]),
    );
    expect(evaluateAt(ledger, 1.5)[0]?.relation).toEqual({ target: { x: 10, y: -20 } });
  });
});

describe('冲突 · derive 细到骨（否则与 pose 同刻会漏报）', () => {
  it('pose:arm 与 derive(root→arm) 同刻 → structure:arm', () => {
    const clip = clipOf([
      birth(),
      { bid: 'b1', id: 'A', action: 'pose:arm', at: 1, dur: 1, params: { deg: 30 } },
      { bid: 'b2', id: 'A', action: 'derive', at: 1, dur: 1, params: { from: 'root', to: 'arm' } },
    ]);
    expect(conflictsOf(clip)).toEqual([{ a: 'b1', b: 'b2', group: 'structure:arm' }]);
  });

  it('pose:root 与 derive(root→arm) 不冲突（不同键）', () => {
    const clip = clipOf([
      birth(),
      { bid: 'b1', id: 'A', action: 'pose:root', at: 1, dur: 1, params: { deg: 30 } },
      { bid: 'b2', id: 'A', action: 'derive', at: 1, dur: 1, params: { from: 'root', to: 'arm' } },
    ]);
    expect(conflictsOf(clip)).toEqual([]);
  });

  it('两条 derive 写同一根目标骨 → 冲突', () => {
    const clip = clipOf([
      birth(),
      { bid: 'b1', id: 'A', action: 'derive', at: 1, dur: 1, params: { from: 'root', to: 'arm' } },
      { bid: 'b2', id: 'A', action: 'derive', at: 1.2, dur: 1, params: { from: 'root', to: 'arm' } },
    ]);
    expect(conflictsOf(clip).map((c) => c.group)).toEqual(['structure:arm']);
  });
});

describe('加载期 · 骨名写错必须在建台时停', () => {
  it('derive 点了不存在的骨：报错提到骨名与原型', async () => {
    const clip = clipOf([
      birth(),
      { bid: 'b1', id: 'A', action: 'derive', at: 1, dur: 1, params: { from: 'root', to: 'ghost' } },
    ]);
    await expect(stageOf(clip)).rejects.toThrow(/ghost/);
  });

  it('pose:<不存在的骨> 同样拦', async () => {
    const clip = clipOf([birth(), { bid: 'b1', id: 'A', action: 'pose:ghost', at: 1, dur: 1, params: { deg: 1 } }]);
    await expect(stageOf(clip)).rejects.toThrow(/ghost/);
  });

  it('derive 改一个本段没有 appear 的实例：报错说清"没有原型可查"', async () => {
    const clip = clipOf([{ bid: 'b1', id: 'Z', action: 'derive', at: 1, dur: 1, params: { from: 'root', to: 'arm' } }]);
    await expect(stageOf(clip)).rejects.toThrow(/没有 appear/);
  });
});

describe('画布 · structure 真的进了 measure / draw，relation 真的进了 hash', () => {
  it('pose 改变盒子（骨转角变了，fig 的 measure 跟着变）', async () => {
    const still = await stageOf(clipOf([birth()]));
    const turned = await stageOf(
      clipOf([birth(), { bid: 'b1', id: 'A', action: 'pose:arm', at: 0, dur: 0.1, params: { deg: 90 } }]),
    );
    const a = frameAt(still, 0.5).instances[0]?.box;
    const b = frameAt(turned, 0.5).instances[0]?.box;
    expect(a).not.toEqual(b);
  });

  it('同一 t：有 point 与没有 point 的 callHash 不同（relation 进了 draw args）', async () => {
    const plain = await stageOf(clipOf([birth()]));
    const pointed = await stageOf(
      clipOf([birth(), { bid: 'b1', id: 'A', action: 'point', at: 0, dur: 0.1, params: { target: 'B' } }]),
    );
    const a = frameAt(plain, 0.5);
    const b = frameAt(pointed, 0.5);
    expect(b.instances[0]?.relation).toEqual({ target: 'B' });
    expect(a.instances[0]?.relation).toBeUndefined();
    expect(b.callHash).not.toBe(a.callHash);
    // measure 的入参里也带 structure（不然"量的时候按静息、画的时候按转过的"会打架）
    const measure = b.calls.find((call) => call.entry === 'measure');
    expect(measure?.args[0]).toMatchObject({ structure: {} });
  });
});
