// 时钟：只管"现在第几秒"，纯的（now / requestFrame 可注入）。
//
// 这里验三件剪辑页真会碰到的语义：从头放 / 从播放头放（`from`）/ 到末尾停住（`loop: false`）。
import { describe, expect, it } from 'vitest';
import { createClock } from '../../host/components/clock/clock.ts';

/** 手动推进的假时钟：每次 `tick()` 拨 `step` 毫秒。 */
function harness(duration: number, options: { from?: number; loop?: boolean; step?: number } = {}) {
  let stamp = 0;
  let pending: ((time: number) => void) | null = null;
  const frames: number[] = [];
  const clock = createClock({
    duration,
    from: options.from,
    loop: options.loop,
    now: () => stamp,
    requestFrame: (callback) => {
      pending = callback;
      return 1;
    },
    cancelFrame: () => {
      pending = null;
    },
    onFrame: (t) => frames.push(t),
  });
  return {
    clock,
    frames,
    tick(times = 1) {
      for (let i = 0; i < times; i += 1) {
        stamp += options.step ?? 250;
        const next = pending;
        pending = null;
        next?.(stamp);
      }
    },
  };
}

describe('createClock', () => {
  it('缺省从 0 开始，按真实毫秒累加', () => {
    const h = harness(2);
    h.clock.start();
    h.tick(2);
    expect(h.frames).toEqual([0.25, 0.5]);
  });

  it('from：从播放头那里开始播（不是从头）', () => {
    const h = harness(2, { from: 1.5 });
    h.clock.start();
    h.tick(1);
    expect(h.frames).toEqual([1.75]);
  });

  it('from 越界：夹进 [0, duration]', () => {
    const h = harness(2, { from: 9, loop: false });
    h.clock.start();
    h.tick(1);
    expect(h.frames).toEqual([2]);
    expect(h.clock.running).toBe(false);
  });

  it('loop: false：到末尾停在 duration，不再出帧', () => {
    const h = harness(1, { loop: false, step: 600 });
    h.clock.start();
    h.tick(1); // 0.6
    h.tick(1); // 1.2 → 夹到 1 并停
    h.tick(1); // 停了，不该再有帧
    expect(h.frames).toEqual([0.6, 1]);
    expect(h.clock.running).toBe(false);
    expect(h.clock.t()).toBe(1);
  });

  it('loop: true（缺省）：越过末尾回零，继续出帧', () => {
    const h = harness(1, { step: 1200 });
    h.clock.start();
    h.tick(1);
    expect(h.frames[0]).toBeCloseTo(0.2, 5);
    h.tick(1);
    expect(h.frames[1]).toBeCloseTo(0.4, 5);
    expect(h.clock.running).toBe(true);
  });

  it('pause 之后不再出帧；stop 回零', () => {
    const h = harness(3);
    h.clock.start();
    h.tick(1);
    h.clock.pause();
    h.tick(1);
    expect(h.frames).toHaveLength(1);
    h.clock.stop();
    expect(h.clock.t()).toBe(0);
  });
});

