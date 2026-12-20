// PPT 控制器的循环拍点：到达循环起点自动回绕、逐拍（下一步）播放到循环终点并跳出（不立刻再进循环）、
// 跳走再跳回 / 入口转场落地后重新按当前位置判定、末页可退出循环且不越界。
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ClipCore } from '../../contract/schema/clip-core';
import type { BeatMarker } from '../../contract/schema/project';
import { filmPptPlans } from '../../runtime/film-ppt';
import { createPptController } from '../../host/export/ppt-controller';
import type { ExportRuntime } from '../../host/export/stage';
import type { PptView, PptViewInfo } from '../../host/export/ppt-view';

const clipOf = (id: string, duration: number, extra: Partial<ClipCore> = {}): ClipCore => ({
  id,
  duration,
  exit: { kind: 'cut' },
  instances: [],
  ...extra,
});

interface RenderedCall {
  readonly info: Omit<PptViewInfo, 'phaseNote'> & { readonly phaseNote?: string };
}

function mountDeck(clips: ClipCore[], beats: BeatMarker[] = []) {
  let now = 0;
  let nextId = 1;
  let queue = new Map<number, FrameRequestCallback>();
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback): number => {
    const id = nextId;
    nextId += 1;
    queue.set(id, cb);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number): void => {
    queue.delete(id);
  });
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const calls: RenderedCall[] = [];
  const view = {
    show: (_frame: unknown, info: RenderedCall['info']) => {
      calls.push({ info });
    },
  } as unknown as PptView;
  const project =
    beats.length > 0
      ? { id: 't', title: 't', output: { w: 1000, h: 800 }, background: '#000000', beats: { beats } }
      : { id: 't', title: 't', output: { w: 1000, h: 800 }, background: '#000000' };
  const runtime = {
    payload: {
      clips,
      project,
    },
  } as unknown as ExportRuntime;
  const plans = filmPptPlans(clips, project);
  const controller = createPptController(view, runtime, plans);
  const advance = (ms: number): void => {
    // 与浏览器一致：每帧 ≤ 50ms，避免触发控制器 0.1s 的防跳帧夹紧。
    let left = ms;
    while (left > 0) {
      const step = Math.min(left, 50);
      left -= step;
      now += step;
      const pending = [...queue.values()];
      queue = new Map();
      for (const cb of pending) cb(now);
    }
  };
  return { controller, plans, calls, advance, pendingCount: () => queue.size };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('PptDeck · 循环拍点', () => {
  it('从普通拍点推进到循环起点后自动回绕；下一步播到循环终点停住（不立刻再进循环）；再点进入下一张', () => {
    const { controller, plans, calls, advance, pendingCount } = mountDeck([clipOf('a', 4), clipOf('b', 2)], [
      { at: 1, loop: true },
      { at: 2 },
    ]);
    expect(plans[0]).toEqual({ entryT: 0, beats: [1, 2], loops: [{ start: 1, end: 2 }] });
    expect(controller.snapshot().phase).toBe('idle');
    expect(calls[0]?.info.beatsTotal).toBe(2);

    controller.nextStep(); // idle → 播到第一个拍点 1（循环起点）
    expect(controller.snapshot().phase).toBe('beat');
    advance(1100); // 到 1 后自动进入循环，余下 0.1s 已在循环里走
    expect(controller.snapshot().phase).toBe('loop');
    expect(controller.snapshot().localT).toBeCloseTo(1.1, 2);
    expect(calls.at(-1)?.info.phaseNote).toBe('循环拍点');
    expect(calls.at(-1)?.info.canNext).toBe(true);
    expect(calls.at(-1)?.info.beatsDone).toBe(1);

    advance(800);
    expect(controller.snapshot().localT).toBeCloseTo(1.9, 2);
    advance(300); // 超过终点 2 → 回绕到 1.2
    expect(controller.snapshot().phase).toBe('loop');
    expect(controller.snapshot().localT).toBeCloseTo(1.2, 2);

    controller.nextStep(); // 退出循环：按逐拍口径从当前位置播到循环终点 2 并停
    expect(controller.snapshot().phase).toBe('beat');
    advance(900); // 当前 1.2 → 终点 2 还需 0.8s
    expect(controller.snapshot().phase).toBe('idle');
    expect(controller.snapshot().localT).toBeCloseTo(2, 6);
    expect(pendingCount()).toBe(0);

    controller.nextStep(); // 本页拍点走完 → 下一张并自动起播（下一页无拍点 → 整段播到最后一帧）
    expect(controller.snapshot().index).toBe(1);
    expect(controller.snapshot().phase).toBe('beat');
    expect(controller.snapshot().localT).toBe(0);
    advance(2000);
    expect(controller.snapshot().phase).toBe('idle');
    expect(controller.snapshot().localT).toBeCloseTo(2, 6);
  });

  it('循环拍点在页入口（entryT）时进页即自动循环；下一步跳到循环终点后停住', () => {
    const { controller, plans, calls, advance } = mountDeck([clipOf('a', 2), clipOf('next', 2)], [{ at: 0, loop: true }]);
    // 循环拍点 0 → 同页没有下一拍 → 到片尾 2；0 在 entryT，不重复列进 beats，片尾 2 保留为停点
    expect(plans[0]).toEqual({ entryT: 0, beats: [2], loops: [{ start: 0, end: 2 }] });
    expect(controller.snapshot().phase).toBe('loop');
    expect(calls[0]?.info.phase).toBe('loop');
    expect(calls[0]?.info.phaseNote).toBe('循环拍点');

    advance(1500);
    expect(controller.snapshot().localT).toBeCloseTo(1.5, 2);
    advance(750);
    expect(controller.snapshot().localT).toBeCloseTo(0.25, 2);

    controller.nextStep();
    expect(controller.snapshot().phase).toBe('beat');
    advance(2000);
    expect(controller.snapshot().phase).toBe('idle');
    expect(controller.snapshot().localT).toBeCloseTo(2, 6);
  });

  it('两个循环拍点首尾相接：从前一个循环跳出到 2 时停在 idle，不立刻掉进后一个循环 [2,3]', () => {
    const { controller, plans, advance } = mountDeck([clipOf('a', 3)], [
      { at: 1, loop: true },
      { at: 2, loop: true },
    ]);
    expect(plans[0]).toEqual({
      entryT: 0,
      beats: [1, 2, 3],
      loops: [
        { start: 1, end: 2 },
        { start: 2, end: 3 },
      ],
    });
    controller.nextStep();
    advance(1000); // 1 到达后自动进入循环 [1,2)
    expect(controller.snapshot().phase).toBe('loop');
    controller.nextStep(); // 跳出 [1,2) → 播到 2 并停
    advance(1000);
    expect(controller.snapshot().phase).toBe('idle');
    expect(controller.snapshot().localT).toBeCloseTo(2, 6);

    controller.nextStep(); // 从 2 正常逐拍到 3（循环 [2,3) 的终点），到达后不再循环
    advance(1000);
    expect(controller.snapshot().phase).toBe('idle');
    expect(controller.snapshot().localT).toBeCloseTo(3, 6);
  });

  it('循环页是末页：循环中 canNext 仍为 true，下一步退出循环停在末尾，之后不再越界也不重启', () => {
    const { controller, calls, advance, pendingCount } = mountDeck([clipOf('only', 2)], [{ at: 0, loop: true }]);
    expect(controller.snapshot().phase).toBe('loop');
    expect(calls[0]?.info.canNext).toBe(true);
    expect(calls[0]?.info.canNextClip).toBe(false);
    advance(400);
    controller.nextStep();
    advance(1700); // 当前 0.4 → 末尾 2 还需 1.6s
    expect(controller.snapshot().phase).toBe('idle');
    expect(controller.snapshot().localT).toBeCloseTo(2, 6);
    expect(pendingCount()).toBe(0);
    const last = calls.at(-1)?.info;
    expect(last?.canNext).toBe(false);
    controller.nextStep();
    expect(controller.snapshot().index).toBe(0);
    expect(controller.snapshot().phase).toBe('idle');
    expect(controller.snapshot().localT).toBeCloseTo(2, 6);
  });

  it('跳走再跳回：只有当前停靠点正好是循环起点才自动开表；页入口的循环拍点跳回后重新循环', () => {
    const { controller, advance } = mountDeck([clipOf('a', 2), clipOf('loop', 2)], [
      { at: 3, loop: true }, // 第二页局部 1s → [1, 2)
    ]);
    controller.jump(1); // 入口 0 不是循环起点 → idle
    expect(controller.snapshot().phase).toBe('idle');
    expect(controller.snapshot().localT).toBe(0);
    controller.nextStep();
    advance(1000); // 到局部 1 自动循环
    expect(controller.snapshot().phase).toBe('loop');
    controller.jump(0);
    expect(controller.snapshot().index).toBe(0);
    expect(controller.snapshot().phase).toBe('idle');

    // 页入口即循环拍点：jump 回去立即进入循环
    const entry = mountDeck([clipOf('a', 2), clipOf('loopAtEntry', 3)], [{ at: 2, loop: true }]);
    entry.controller.jump(1);
    expect(entry.controller.snapshot().phase).toBe('loop');
    expect(entry.controller.snapshot().localT).toBe(0);
    entry.advance(500);
    expect(entry.controller.snapshot().localT).toBeCloseTo(0.5, 2);
    entry.controller.jump(0);
    expect(entry.controller.snapshot().phase).toBe('idle');
    entry.controller.jump(1);
    expect(entry.controller.snapshot().phase).toBe('loop');
    expect(entry.controller.snapshot().localT).toBe(0);
  });

  it('带入口转场的循环页：转场结束落在 entryT 即循环起点时自动开表', () => {
    const { controller, advance } = mountDeck(
      [clipOf('a', 2), clipOf('loopB', 3, { transitionIn: { kind: 'crossfade', dur: 0.8 } })],
      [{ at: 2, loop: true }], // 第二页局部 0 → 夹到 entryT=0.8 起循环到片尾 3
    );
    controller.nextStep(); // 第一页无拍点 → 进入下一张并播入口转场
    expect(controller.snapshot().phase).toBe('transition');
    advance(900);
    expect(controller.snapshot().index).toBe(1);
    expect(controller.snapshot().phase).toBe('loop');
    expect(controller.snapshot().localT).toBeGreaterThanOrEqual(0.8);
    expect(controller.snapshot().localT).toBeLessThan(3);
  });
});