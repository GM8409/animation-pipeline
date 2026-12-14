// B1b · 账本与求值：两种 appear、move、carry、加载期参数校验、纯函数
//
// 这一批的核心断言只有一句：**同一个 (clip, t) 永远得同一份结果**。
// 所以用例都写成"手算过的数"，不用快照——快照会把实现错误也一起固化下来。
import { describe, expect, it } from 'vitest';
import { ClipSchema } from '../../contract/schema/index';
import { validate } from '../../contract/validate';
import { buildLedger } from '../../runtime/ledger';
import { evaluateAt } from '../../runtime/evaluate';
import type { Clip } from '../../contract/schema/clip';

const clipOf = (behaviors: unknown[], entry: string[] = []): Clip => {
  const raw = {
    id: 'c1',
    duration: 3,
    entry,
    exit: { kind: 'cut' },
    channels: [{ id: 'cam', channel: 'cam', blocks: [{ bid: 'k0', at: 0, rect: { x: -960, y: -540, w: 1920, h: 1080 } }] }],
    behaviors,
  };
  const result = validate(ClipSchema, raw, 'clips/c1.json');
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.data;
};

const appear = (params: Record<string, unknown>, at = 0, dur = 0.4, bid = 'b1') => ({
  bid,
  id: 'A',
  action: 'appear',
  at,
  dur,
  // proto 是出生必填项（实例与原型的唯一绑定点），夹具统一给 card。
  params: { proto: 'card', ...params },
});

describe('两种 appear · 即时入场与延迟入场', () => {
  it('即时入场：t=0 就在场上（alpha 0），到 dur 时 alpha 1', () => {
    const ledger = buildLedger(clipOf([appear({ x: 100, y: 50, opacity: [0, 1] })]));
    expect(evaluateAt(ledger, 0)).toEqual([
      { id: 'A', proto: 'card', at: { x: 100, y: 50 }, size: { w: 0, h: 0 }, content: {}, alpha: 0, focus: 1, depth: 1, structure: {}, relation: null },
    ]);
    expect(evaluateAt(ledger, 0.2)[0]?.alpha).toBe(0.5);
    expect(evaluateAt(ledger, 0.4)[0]?.alpha).toBe(1);
    // 之后没有行为 → 静止（静态构图也是一条行为）
    expect(evaluateAt(ledger, 2.9)[0]).toEqual({
      id: 'A',
      proto: 'card',
      at: { x: 100, y: 50 },
      size: { w: 0, h: 0 },
      content: {},
      alpha: 1,
      focus: 1,
      depth: 1,
      structure: {},
      relation: null,
    });
  });

  it('延迟入场：at 之前不在场上，at 那一刻 alpha 从 0 起', () => {
    const ledger = buildLedger(clipOf([appear({ x: 0, y: 0, opacity: [0, 1] }, 0.5)]));
    expect(evaluateAt(ledger, 0)).toEqual([]);
    expect(evaluateAt(ledger, 0.499)).toEqual([]);
    expect(evaluateAt(ledger, 0.5)[0]?.alpha).toBe(0);
    expect(evaluateAt(ledger, 0.7)[0]?.alpha).toBe(0.5);
  });

  it('延迟入场 + edit:true：t=0 就看得见，且是完成态（D11）', () => {
    const ledger = buildLedger(clipOf([appear({ x: 0, y: 0, opacity: [0, 1] }, 0.5)]));
    expect(evaluateAt(ledger, 0, { edit: true })).toEqual([
      { id: 'A', proto: 'card', at: { x: 0, y: 0 }, size: { w: 0, h: 0 }, content: {}, alpha: 1, focus: 1, depth: 1, structure: {}, relation: null },
    ]);
  });

  it('不给 opacity 就是直接 1，没有淡入', () => {
    const ledger = buildLedger(clipOf([appear({ x: 1, y: 2 })]));
    expect(evaluateAt(ledger, 0)[0]?.alpha).toBe(1);
  });
});

describe('move · 从上一处到落点', () => {
  const clip = () =>
    clipOf([
      appear({ x: 0, y: 0 }, 0, 0.1, 'b1'),
      { bid: 'b2', id: 'A', action: 'move', at: 0.5, dur: 1, params: { to: { x: 100, y: 40 } } },
    ]);

  it('at 之前不动，中点走一半，结束正好到落点', () => {
    const ledger = buildLedger(clip());
    expect(evaluateAt(ledger, 0.4)[0]?.at).toEqual({ x: 0, y: 0 });
    expect(evaluateAt(ledger, 1)[0]?.at).toEqual({ x: 50, y: 20 });
    expect(evaluateAt(ledger, 1.5)[0]?.at).toEqual({ x: 100, y: 40 });
    expect(evaluateAt(ledger, 2.9)[0]?.at).toEqual({ x: 100, y: 40 });
  });

  it('inOut 缓动：中点仍在正中，四分之一处比线性慢', () => {
    const ledger = buildLedger(
      clipOf([
        appear({ x: 0, y: 0 }, 0, 0.1, 'b1'),
        {
          bid: 'b2',
          id: 'A',
          action: 'move',
          at: 0,
          dur: 1,
          params: { to: { x: 100, y: 0 }, ease: 'inOut' },
        },
      ]),
    );
    expect(evaluateAt(ledger, 0.5)[0]?.at.x).toBeCloseTo(50, 6);
    // smoothstep(0.25) = 0.15625 < 0.25
    expect(evaluateAt(ledger, 0.25)[0]?.at.x).toBeCloseTo(15.625, 6);
  });
});

describe('账本 · 只从 clip 重建', () => {
  it('轨道顺序 = 首次出现顺序，桶内按 at 排序（同刻保持文件顺序）', () => {
    const ledger = buildLedger(
      clipOf([
        { bid: 'b1', id: 'B', action: 'appear', at: 0.5, dur: 0.1, params: { proto: 'card' } },
        { bid: 'b2', id: 'A', action: 'appear', at: 0.2, dur: 0.1, params: { proto: 'card' } },
        { bid: 'b3', id: 'B', action: 'move', at: 0.1, dur: 0.1, params: { to: { x: 0, y: 0 } } },
      ]),
    );
    expect(ledger.lanes.map((lane) => lane.id)).toEqual(['B', 'A']);
    expect(ledger.lanes[0]?.behaviors.map((behavior) => behavior.bid)).toEqual(['b3', 'b1']);
  });

  it('建两次互不共享：改第二份的轨道不影响第一份', () => {
    const clip = clipOf([appear({ x: 0, y: 0 })]);
    const first = buildLedger(clip);
    const second = buildLedger(clip);
    expect(first.lanes).not.toBe(second.lanes);
    expect(first.lanes).toEqual(second.lanes);
    expect(first.lanes[0]).not.toBe(second.lanes[0]);
  });

  it('carry：entry 里的 id 进账本；没给初值时点名"接不上"，不瞎猜成原点', () => {
    const ledger = buildLedger(clipOf([appear({ x: 5, y: 5 })], ['Z']));
    expect(ledger.carried).toEqual(['Z']);
    expect(ledger.lanes.map((lane) => lane.id)).toEqual(['Z', 'A']);
    // 初值由 `runtime/carry.ts` 从上一段末态递进来；没递进来就是数据接错段。
    expect(() => evaluateAt(ledger, 0)).toThrow(/entry 里，但上一段收尾时并不在场/);
  });

  it('未实现的动词记进 pending，不抛、不装作做过', () => {
    const ledger = buildLedger(
      clipOf([
        appear({ x: 0, y: 0 }),
        // `morph` / `derive` / `point` 在 B5a 已实现，这里换成本批仍不做的那两个：
        // `vanish`（D7 表里在，但求值不接）与素材自定义的 `pulse`。
        { bid: 'b2', id: 'A', action: 'vanish', at: 0.5, dur: 0.5, params: { opacity: [1, 0] } },
        { bid: 'b3', id: 'A', action: 'pulse', at: 1, dur: 0.5, params: {} },
      ]),
    );
    expect(ledger.pending).toEqual(['vanish', 'pulse']);
  });
});

describe('加载期 · 参数不合法就停在建账本', () => {
  // 默认带 proto：这一组验的是「别的键写错」，别被「缺 proto」抢先报。
  const rejects = (params: Record<string, unknown>, action = 'appear', extra = {}) =>
    buildLedger(
      clipOf([{ bid: 'b1', id: 'A', action, at: 0, dur: 0.5, params: { proto: 'card', ...params }, ...extra }]),
    );

  it('appear 只给 x 不给 y 时拒，报在缺的那个键上', () => {
    expect(() => rejects({ x: 10 })).toThrow(/y: x 与 y 要么都给/);
  });

  it('appear 没写 proto 时拒（实例必须说清自己是谁生的）', () => {
    expect(() =>
      buildLedger(clipOf([{ bid: 'b1', id: 'A', action: 'appear', at: 0, dur: 0.5, params: {} }])),
    ).toThrow(/proto/);
  });

  it('appear 里写 dur 就拒（时长属于行为，不在参数里）', () => {
    expect(() => rejects({ x: 0, y: 0, dur: 0.4 })).toThrow(/dur/);
  });

  it('appear 里写未实现的 effect 就拒，不静默忽略', () => {
    expect(() => rejects({ x: 0, y: 0, effect: 'pop' })).toThrow(/effect/);
  });

  it('move 的 ease 只认表里的两个', () => {
    expect(() =>
      rejects({ to: { x: 0, y: 0 }, ease: 'bounce' }, 'move'),
    ).toThrow(/ease/);
  });

  it('move 的 to 缺坐标时拒', () => {
    expect(() => rejects({ to: { x: 0 } }, 'move')).toThrow(/y/);
  });
});

describe('同刻同实例两条行为 · 出生永远先于其它动词', () => {
  const move = (bid = 'b2') => ({
    bid,
    id: 'A',
    action: 'move',
    at: 0.4,
    dur: 0.4,
    params: { to: { x: 100, y: 0 }, ease: 'linear' },
  });
  const birth = (bid = 'b1') => appear({ x: 0, y: 0 }, 0.4, 0.01, bid);

  it('文件里 move 写在 appear 前面，结果与反序相同：move 没有被吃掉', () => {
    const moveFirst = evaluateAt(buildLedger(clipOf([move(), birth()])), 0.8)[0];
    const birthFirst = evaluateAt(buildLedger(clipOf([birth(), move()])), 0.8)[0];
    expect(moveFirst?.at.x).toBe(100);
    expect(birthFirst?.at.x).toBe(100);
    expect(moveFirst).toEqual(birthFirst);
  });

  it('账本把 appear 排在同刻的 move 之前（不是靠文件顺序撞对）', () => {
    const ledger = buildLedger(clipOf([move(), birth()]));
    expect(ledger.lanes[0]?.behaviors.map((behavior) => behavior.bid)).toEqual(['b1', 'b2']);
  });

  it('同刻两条 move 仍按文件顺序：这是真冲突，留给 B2 的冲突检测报，不靠排序掩盖', () => {
    const a = { ...move('b1'), params: { to: { x: 10, y: 0 }, ease: 'linear' as const } };
    const b = { ...move('b2'), params: { to: { x: 90, y: 0 }, ease: 'linear' as const } };
    const ledger = buildLedger(clipOf([birth('b0'), a, b]));
    expect(ledger.lanes[0]?.behaviors.map((behavior) => behavior.bid)).toEqual(['b0', 'b1', 'b2']);
  });
});

describe('纯度 · 同一 t 两次求值逐字段相等', () => {
  it('连调三次结果相同，且不返回内部可变引用', () => {
    const clip = clipOf([appear({ x: 3, y: 4 }, 0, 0.2)]);
    const ledger = buildLedger(clip);
    const a = evaluateAt(ledger, 0.1);
    const b = evaluateAt(ledger, 0.1);
    const c = evaluateAt(ledger, 0.1);
    expect(b).toEqual(a);
    expect(c).toEqual(a);
    expect(b[0]).not.toBe(a[0]);
  });
});
