// B1c · 放映时钟：在壳里，不在后端（arch-2 E14）
//
// B3b 挪位：原本在 host/play/ 下，编排页成为第二个消费者后移到 host/components/clock/。
// 实现一个字没改——它本来就是纯的（now / requestFrame 都可注入）。
//
// 时间只有一条来源：真实秒。`t` 由 `now()` 的差累加，不按"第几帧 × 1/60"算——
// 后者在掉帧的机器上会让片子变慢，而 `callHash` 是按 `t` 取的，于是两台机器对不上同一个时刻。
//
// `now` / `requestFrame` 都可注入：测试里不需要真的等 16 ms。
import type { Secs } from '../../../contract/types.ts';

export interface ClockOptions {
  /** 一段的总长；到末尾后按 `loop` 决定回零还是停。 */
  readonly duration: Secs;
  readonly onFrame: (t: Secs) => void;
  readonly now?: () => number;
  readonly requestFrame?: (callback: (time: number) => void) => number;
  readonly cancelFrame?: (handle: number) => void;
  readonly loop?: boolean;
  /**
   * 从第几秒开始（缺省 0）。剪辑页要"从播放头那里开始播"：在 2.0s 处按播放
   * 却从头放，是最容易被当成 bug 的手感问题。
   */
  readonly from?: Secs;
}

export interface Clock {
  /** 当前时刻（秒）。 */
  t(): Secs;
  start(): void;
  pause(): void;
  resume(): void;
  stop(): void;
  readonly running: boolean;
}

export function createClock(options: ClockOptions): Clock {
  const now = options.now ?? (() => performance.now());
  const request = options.requestFrame ?? ((callback) => requestAnimationFrame(callback));
  const cancel = options.cancelFrame ?? ((handle) => cancelAnimationFrame(handle));
  const loop = options.loop ?? true;

  let t = Math.min(Math.max(options.from ?? 0, 0), options.duration);
  let last = now();
  let handle: number | null = null;
  let running = false;

  const tick = (): void => {
    if (!running) return;
    const stamp = now();
    // 掉帧时 dt 会大，但不夹紧：夹紧等于让片子变慢，而"变慢"是不会报错的错。
    const dt = Math.max(0, (stamp - last) / 1000);
    last = stamp;
    t += dt;
    if (t > options.duration) {
      if (!loop) {
        t = options.duration;
        running = false;
        options.onFrame(t);
        return;
      }
      t = t % options.duration;
    }
    options.onFrame(t);
    handle = request(tick);
  };

  return {
    t: () => t,
    start() {
      if (running) return;
      running = true;
      last = now();
      handle = request(tick);
    },
    pause() {
      running = false;
      if (handle !== null) cancel(handle);
      handle = null;
    },
    resume() {
      if (running) return;
      running = true;
      last = now();
      handle = request(tick);
    },
    stop() {
      running = false;
      if (handle !== null) cancel(handle);
      handle = null;
      t = 0;
    },
    get running() {
      return running;
    },
  };
}
