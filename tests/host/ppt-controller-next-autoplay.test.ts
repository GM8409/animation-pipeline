// PPT 控制器 · 跨页自动续播：上一页最后一拍「下一步」进入下一页时视作下一页第一拍开始，
// 转场/落页后自动起播下一页第一拍；下一页没有拍点则从入口一路播到最后一帧（不卡在入口或自动关键帧拍点上）。
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ClipCore, ClipInstance } from '../../contract/schema/clip-core';
import type { BeatMarker } from '../../contract/schema/project';
import { filmPptPlans } from '../../runtime/film-ppt';
import { createPptController } from '../../host/export/ppt-controller';
import type { ExportRuntime } from '../../host/export/stage';
import type { PptView, PptViewInfo } from '../../host/export/ppt-view';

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

function mountDeck(clips: ClipCore[], beats: BeatMarker[]) {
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
  const runtime = { payload: { clips, project } } as unknown as ExportRuntime;
  const plans = filmPptPlans(clips, project);
  const controller = createPptController(view, runtime, plans);
  const advance = (ms: number): void => {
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

describe('PptDeck · 跨页自动续播', () => {
  it('上一页最后一拍下一步 → 入下一页入口转场后自动播到第一拍停住，不额外要求点击、也不多播一滴', () => {
    const { controller, plans, advance } = mountDeck(
      [
        animatedClip('a', 2, [0, 1]),
        animatedClip('b', 4, [0, 0.8, 1.6], { transitionIn: { kind: 'crossfade', dur: 0.4 } }),
      ],
      [{ at: 1 }, { at: 2.8 }, { at: 3.6 }],
    );
    expect(plans[0]).toEqual({ entryT: 0, beats: [1] });
    expect(plans[1]).toEqual({ entryT: 0.4, beats: [0.8, 1.6] });

    controller.nextStep(); // 页 0：0 → 1
    advance(1000);
    expect(controller.snapshot().phase).toBe('idle');
    expect(controller.snapshot().localT).toBeCloseTo(1, 6);

    controller.nextStep(); // 页 0 最后一拍 → 页 1 入口转场（带自动续播）
    expect(controller.snapshot().phase).toBe('transition');
    expect(controller.snapshot().index).toBe(0);
    advance(400); // 转场结束落 entryT 0.4，立即起播向第一拍 0.8
    expect(controller.snapshot().index).toBe(1);
    expect(controller.snapshot().phase).toBe('beat');
    expect(controller.snapshot().localT).toBeCloseTo(0.4, 6);

    advance(400); // 到达第一拍 0.8 → 停住等下一次点击，不自动往 1.6 走
    expect(controller.snapshot().phase).toBe('idle');
    expect(controller.snapshot().localT).toBeCloseTo(0.8, 6);
    advance(500);
    expect(controller.snapshot().phase).toBe('idle');
    expect(controller.snapshot().localT).toBeCloseTo(0.8, 6);

    controller.nextStep(); // 正常逐拍到 1.6
    advance(800);
    expect(controller.snapshot().phase).toBe('idle');
    expect(controller.snapshot().localT).toBeCloseTo(1.6, 6);
  });

  it('下一页拍点被删空（项目拍点表存在、本页 0 拍）：下一步入页后自动整段播到最后一帧，不让再点一次、不停在关键帧', () => {
    const { controller, plans, advance, pendingCount } = mountDeck(
      [
        animatedClip('a', 2, [0, 1]),
        animatedClip('b', 3, [0, 0.6], { transitionIn: { kind: 'dip', dur: 0.5 } }),
      ],
      [{ at: 1 }], // 项目拍点表只有页 0 的拍点，页 1 拍点被删空
    );
    expect(plans[1]).toEqual({ entryT: 0.5, beats: [] });

    controller.nextStep(); // 页 0：0 → 1
    advance(1000);
    expect(controller.snapshot().phase).toBe('idle');

    controller.nextStep(); // 页 0 最后一拍 → 页 1 入口转场
    expect(controller.snapshot().phase).toBe('transition');
    advance(550); // 转场结束落 entryT 0.5，无拍点 → 立刻从 0.5 播向片尾 3（多 1 帧容差避开浮点进度）
    expect(controller.snapshot().index).toBe(1);
    expect(controller.snapshot().phase).toBe('beat');
    expect(controller.snapshot().localT).toBeCloseTo(0.5, 6);

    advance(500); // 中途持续在播，不停在 0.6 关键帧也不停在入口
    expect(controller.snapshot().phase).toBe('beat');
    expect(controller.snapshot().localT).toBeGreaterThan(0.9);

    advance(2000); // 到最后一帧 3 才停住
    expect(controller.snapshot().phase).toBe('idle');
    expect(controller.snapshot().localT).toBeCloseTo(3, 6);
    expect(pendingCount()).toBe(0);
    controller.nextStep(); // 末页已到最后一帧，不越界也不再播
    expect(controller.snapshot().index).toBe(1);
    expect(controller.snapshot().phase).toBe('idle');
    expect(controller.snapshot().localT).toBeCloseTo(3, 6);
  });

  it('上一页最后一拍播放途中再按（跳拍）→ 落到该拍后同样自动进入下一页并起播第一拍', () => {
    const { controller, advance } = mountDeck(
      [animatedClip('a', 2, [0, 1]), animatedClip('b', 4, [0, 1, 2])],
      [{ at: 1 }, { at: 3 }, { at: 4 }],
    );
    controller.nextStep(); // 页 0：0 → 1
    advance(200);
    expect(controller.snapshot().phase).toBe('beat');
    controller.nextStep(); // 跳拍落到 1（本页最后一拍）→ 页 1 并自动起播第一拍（1）
    expect(controller.snapshot().index).toBe(1);
    expect(controller.snapshot().phase).toBe('beat');
    expect(controller.snapshot().localT).toBeCloseTo(0, 6);
    advance(1000);
    expect(controller.snapshot().phase).toBe('idle');
    expect(controller.snapshot().localT).toBeCloseTo(1, 6);
  });
});