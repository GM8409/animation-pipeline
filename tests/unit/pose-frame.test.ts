// 姿态坞的纯算术：帧步进不漂、此刻覆盖哪一块、空档期带出哪个角度
//
// 这三条都是"人手一按就会碰到的边界"，且在坞里看不出来——所以放在纯函数里证明。
import { describe, expect, it } from 'vitest';
import type { Behavior } from '../../contract/schema/behavior';
import { coveringOf, FRAME_SECONDS, heldDegOf, spansOf, stepBy } from '../../host/app/docks/pose-frame';

const pose = (bid: string, id: string, bone: string, at: number, dur: number, deg: number): Behavior =>
  ({ bid, id, action: `pose:${bone}`, at, dur, params: { deg } }) as unknown as Behavior;

describe('stepBy：逐帧步进落在帧网格上', () => {
  it('往前一帧是 1/30，往回一帧在 0 处停住', () => {
    expect(FRAME_SECONDS).toBeCloseTo(1 / 30, 10);
    expect(stepBy(0, 1)).toBe(0.0333);
    expect(stepBy(0, -1)).toBe(0);
    expect(stepBy(0.5, -1)).toBe(0.4667);
  });

  it('连按 30 帧正好到 1s，不攒浮点误差', () => {
    let t = 0;
    for (let i = 0; i < 30; i += 1) t = stepBy(t, 1);
    expect(t).toBe(1);
  });

  it('已经不在网格上的时刻（人拖出来的 0.4712）先吸附最近帧再走', () => {
    expect(stepBy(0.4712, 0)).toBe(0.4667);
    expect(stepBy(0.4712, 1)).toBe(0.5);
  });
});

describe('spansOf：只挑这个实例、这根骨', () => {
  const blocks = [
    pose('b1', 'A', 'upper', 0.5, 0.3, 30),
    pose('b2', 'A', 'fore', 1, 0.3, -45),
    pose('b3', 'B', 'upper', 1, 0.3, 90),
    { bid: 'b4', id: 'A', action: 'move', at: 0, dur: 1, params: { to: 0 } } as unknown as Behavior,
  ];

  it('别根骨、别的实例、别的动作都不进来，顺序按文件顺序', () => {
    expect(spansOf(blocks, 'A', 'upper')).toEqual([{ bid: 'b1', at: 0.5, dur: 0.3, deg: 30 }]);
    expect(spansOf(blocks, 'A', 'fore').map((span) => span.deg)).toEqual([-45]);
    expect(spansOf(blocks, 'B', 'upper')).toHaveLength(1);
  });

  it('params 里没有 deg 时读成 0，不抛也不产 NaN', () => {
    const odd = [{ bid: 'b9', id: 'A', action: 'pose:upper', at: 0, dur: 0.3, params: {} } as unknown as Behavior];
    expect(spansOf(odd, 'A', 'upper')[0]?.deg).toBe(0);
  });
});

describe('coveringOf：此刻写下去会改哪一块', () => {
  const spans = [
    { bid: 'b1', at: 0.5, dur: 0.3, deg: 30 },
    { bid: 'b2', at: 1.4, dur: 0.3, deg: 60 },
  ];

  it('区间两端都算在里面（与 setPose 的覆盖判定同一口径）', () => {
    expect(coveringOf(spans, 0.5)?.bid).toBe('b1');
    expect(coveringOf(spans, 0.8)?.bid).toBe('b1');
    expect(coveringOf(spans, 0.8334)).toBeNull();
  });

  it('夹在两块中间报"无块"：写入会新建', () => {
    expect(coveringOf(spans, 1.0)).toBeNull();
    expect(coveringOf(spans, 1.4)?.bid).toBe('b2');
  });

  it('两块同时命中时取起点更靠后的那块（真冲突交给 setPose 抛）', () => {
    const overlap = [
      { bid: 'old', at: 0, dur: 1, deg: 0 },
      { bid: 'new', at: 0.5, dur: 1, deg: 45 },
    ];
    expect(coveringOf(overlap, 0.6)?.bid).toBe('new');
  });
});

describe('heldDegOf：框里该显示哪个角度', () => {
  const spans = [
    { bid: 'b1', at: 0.5, dur: 0.3, deg: 30 },
    { bid: 'b2', at: 1.4, dur: 0.3, deg: 60 },
  ];

  it('块走完不回落到 0：空档里带出的仍是最后一块的角度', () => {
    expect(heldDegOf(spans, 1.0)?.deg).toBe(30);
    expect(heldDegOf(spans, 1.0)?.bid).toBe('b1');
  });

  it('第一块之前没有角度可带（null），写入就是全新一块', () => {
    expect(heldDegOf(spans, 0.2)).toBeNull();
  });

  it('t 在第二块前一刻取第一块、到点立刻换第二块', () => {
    expect(heldDegOf(spans, 1.4)?.bid).toBe('b2');
    expect(heldDegOf(spans, 1.3999)?.bid).toBe('b1');
  });
});