// PPT 控制器 · 跳拍：当前拍播放途中再次触发 nextStep 时，直接跳到当前拍目标点并立刻开始播下一拍，
// 不先停成 idle；覆盖普通拍点连续跳、落到循环起点自动开表、退出循环途中跳到下一页、末页停住。
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ClipCore, ClipInstance } from '../../contract/schema/clip-core';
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

/** 带基础位移关键帧的卡片页：关键帧时刻贴合拍点，clipPptPlan 才会保留这些拍点停点。 */
const animatedClip = (id: string, duration: number, keyTimes: readonly number[], extra: Partial<ClipCore> = {}): ClipCore => {
  const instance: ClipInstance = {
    id: 'a',
    proto: '',
    existence: { at: 0, dur: duration },
    placement: { x: 100, y: 540, rot: 0, scale: 1 },
    motion: { base: { x: keyTimes.map((t, i) => ({ t, v: 100 + i * 100 })) } },
    card: {
      width: 100,
      height: 80,
      radius: 8,
      fill: '#3d5a80',
      borderWidth: 1,
      borderColor: '#ffffff',
    },
  };
  return { id, duration, exit: { kind: 'cut' }, instances: [instance], ...extra };
};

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
  const project = { id: 't', title: 't', output: { w: 1000, h: 800 }, background: '#000000', beats: { beats } };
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

describe('PptDeck · 跳拍', () => {
  it('当前拍播放途中再按：直接跳到该拍目标点并立刻开始播下一拍（不先停成 idle）', () => {
    const { controller, advance } = mountDeck([animatedClip('a', 5, [0, 1, 2, 3, 4])], [
      { at: 1 },
      { at: 2 },
      { at: 3 },
      { at: 4 },
    ]);
    expect(controller.snapshot().phase).toBe('idle');

    controller.nextStep(); // 0 → 1
    advance(200);
    expect(controller.snapshot().phase).toBe('beat');
    expect(controller.snapshot().localT).toBeCloseTo(0.2, 2);

    controller.nextStep(); // 跳拍：落到 1，立刻起播 1 → 2
    expect(controller.snapshot().phase).toBe('beat');
    expect(controller.snapshot().localT).toBeCloseTo(1, 6);
    advance(250);
    expect(controller.snapshot().phase).toBe('beat');
    expect(controller.snapshot().localT).toBeCloseTo(1.25, 2);

    controller.nextStep(); // 再跳一拍：落到 2，立刻起播 2 → 3
    expect(controller.snapshot().phase).toBe('beat');
    expect(controller.snapshot().localT).toBeCloseTo(2, 6);
    advance(1000); // 到 3 自然落定后停住，不自动往 4 走
    expect(controller.snapshot().phase).toBe('idle');
    expect(controller.snapshot().localT).toBeCloseTo(3, 6);
  });

  it('跳拍落到循环拍点起点时直接开表进入循环（持续播放）', () => {
    const { controller, advance } = mountDeck([animatedClip('a', 3, [0, 1, 2])], [
      { at: 1, loop: true },
      { at: 2 },
    ]);
    controller.nextStep(); // 0 → 1
    advance(200);
    expect(controller.snapshot().phase).toBe('beat');
    controller.nextStep(); // 跳拍：落到循环起点 1 → 立刻进入 loop
    expect(controller.snapshot().phase).toBe('loop');
    expect(controller.snapshot().localT).toBeCloseTo(1, 6);
    advance(200);
    expect(controller.snapshot().phase).toBe('loop');
    expect(controller.snapshot().localT).toBeCloseTo(1.2, 2);
  });

  it('退出循环的途中再跳拍：落到循环终点后去下一张，不会立刻掉回循环', () => {
    const { controller, advance } = mountDeck([animatedClip('a', 4, [0, 1, 2]), clipOf('b', 2)], [
      { at: 1, loop: true },
      { at: 2 },
    ]);
    controller.nextStep(); // 0 → 1 后自动进循环
    advance(1100);
    expect(controller.snapshot().phase).toBe('loop');
    controller.nextStep(); // 循环中点击 → 退出循环，播向终点 2
    expect(controller.snapshot().phase).toBe('beat');
    advance(100);
    controller.nextStep(); // 退出途中再按 → 落到 2，不重新进循环，去下一张并自动起播（下一页无拍点 → 播到最后一帧）
    expect(controller.snapshot().index).toBe(1);
    expect(controller.snapshot().phase).toBe('beat');
    expect(controller.snapshot().localT).toBe(0);
    expect(controller.snapshot().index).not.toBe(0);
    advance(2000);
    expect(controller.snapshot().phase).toBe('idle');
    expect(controller.snapshot().localT).toBeCloseTo(2, 6);
  });

  it('末页最后一拍播放途中再按：落到最后一拍后停住，不越界', () => {
    const { controller, advance, pendingCount } = mountDeck([animatedClip('only', 3, [0, 1, 2])], [{ at: 1 }, { at: 2 }]);
    controller.nextStep(); // 0 → 1
    controller.nextStep(); // 跳拍：1 → 2
    expect(controller.snapshot().phase).toBe('beat');
    controller.nextStep(); // 跳拍：落到最后一拍 2，没有下一拍也没有下一页 → idle
    expect(controller.snapshot().phase).toBe('idle');
    expect(controller.snapshot().localT).toBeCloseTo(2, 6);
    expect(pendingCount()).toBe(0);
    advance(300);
    expect(controller.snapshot().localT).toBeCloseTo(2, 6);
  });
});