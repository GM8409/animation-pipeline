// 核心求值：存在 gate、通道独立插值、缓动/定格、渐入渐出。
// 关键断言：基础变换与骨姿态各自采样、同时过渡，求值结果保持两份独立读数。
import { describe, expect, it } from 'vitest';
import { ClipCoreSchema } from '../../contract/schema/clip-core';
import type { ClipCore } from '../../contract/schema/clip-core';
import { evaluateClipCore, evaluateCoreInstance, sampleAngleTrack, sampleTrack, shortestAngleDelta } from '../../runtime/core-eval';

const clipOf = (instances: unknown[], duration = 4): ClipCore =>
  ClipCoreSchema.parse({ id: 'c1', duration, exit: { kind: 'cut' }, instances });

const instanceOf = (over: Record<string, unknown> = {}) => ({
  id: 'A',
  proto: 'card',
  existence: { at: 1, dur: 2 },
  placement: { x: 100, y: 200, rot: 0, scale: 1 },
  ...over,
});

const one = (over: Record<string, unknown> = {}) => clipOf([instanceOf(over)]).instances[0]!;

describe('sampleTrack · 单通道插值', () => {
  it('没有轨道用 fallback；前后保持首尾帧', () => {
    const keys = [
      { t: 0.5, v: 10 },
      { t: 1.5, v: 30 },
    ];
    expect(sampleTrack(undefined, 7, 0)).toBe(7);
    expect(sampleTrack(keys, 0, 0)).toBe(10);
    expect(sampleTrack(keys, 0, 0.5)).toBe(10);
    expect(sampleTrack(keys, 0, 2)).toBe(30);
  });

  it('linear / inOut / hold', () => {
    const linear = [
      { t: 0, v: 0 },
      { t: 2, v: 100 },
    ];
    const inOut = [
      { t: 0, v: 0, ease: 'inOut' as const },
      { t: 2, v: 100 },
    ];
    const hold = [
      { t: 0, v: 0, ease: 'hold' as const },
      { t: 2, v: 100 },
    ];
    expect(sampleTrack(linear, 0, 1)).toBe(50);
    // smoothstep(0.25) = 0.25^2 * (3 - 0.5) = 0.15625
    expect(sampleTrack(inOut, 0, 0.5)).toBeCloseTo(15.625, 6);
    expect(sampleTrack(hold, 0, 1.99)).toBe(0);
    expect(sampleTrack(hold, 0, 2)).toBe(100);
  });
});

describe('sampleAngleTrack · 角度走最短弧', () => {
  it('角度差归一到 (-180, 180]，±180° 保留原方向', () => {
    expect(shortestAngleDelta(-170, 170)).toBe(-20);
    expect(shortestAngleDelta(170, -170)).toBe(20);
    expect(shortestAngleDelta(0, 360)).toBe(0);
    expect(shortestAngleDelta(0, 180)).toBe(180);
    expect(shortestAngleDelta(0, -180)).toBe(-180);
  });

  it('跨 ±180° 边界沿小弧插值，不绕大圈', () => {
    // -170° → +170°：沿 -20° 小弧（-170 → -180 → -190，等价于 +170）
    const negToPos = [
      { t: 0, v: -170 },
      { t: 2, v: 170 },
    ];
    expect(sampleAngleTrack(negToPos, 0, 1)).toBeCloseTo(-180, 6);
    expect(sampleAngleTrack(negToPos, 0, 1.5)).toBeCloseTo(-185, 6);
    expect(sampleAngleTrack(negToPos, 0, 2)).toBe(170);
    // +170° → -170°：沿 +20° 小弧（170 → 180 → 190，等价于 -170）
    const posToNeg = [
      { t: 0, v: 170 },
      { t: 2, v: -170 },
    ];
    expect(sampleAngleTrack(posToNeg, 0, 1)).toBeCloseTo(180, 6);
    expect(sampleAngleTrack(posToNeg, 0, 1.5)).toBeCloseTo(185, 6);
    expect(sampleAngleTrack(posToNeg, 0, 2)).toBe(-170);
  });

  it('普通小角度与 ease / hold 语义保持不变', () => {
    const linear = [
      { t: 0, v: 10 },
      { t: 2, v: 50 },
    ];
    expect(sampleAngleTrack(linear, 0, 1)).toBe(30);
    const hold = [
      { t: 0, v: -170, ease: 'hold' as const },
      { t: 2, v: 170 },
    ];
    expect(sampleAngleTrack(hold, 0, 1)).toBe(-170);
    expect(sampleAngleTrack(hold, 0, 2)).toBe(170);
    const inOut = [
      { t: 0, v: -170, ease: 'inOut' as const },
      { t: 2, v: 170 },
    ];
    // smoothstep(0.25) = 0.15625 → -170 + (-20) * 0.15625
    expect(sampleAngleTrack(inOut, 0, 0.5)).toBeCloseTo(-173.125, 6);
  });
});

describe('evaluateCoreInstance · 存在与姿态', () => {
  it('存在区间外不出现；没有轨道时回落到出生布局', () => {
    const inst = one();
    expect(evaluateCoreInstance(inst, 0.99)).toBeNull();
    expect(evaluateCoreInstance(inst, 3.01)).toBeNull();
    expect(evaluateCoreInstance(inst, 1)?.base).toEqual({ x: 100, y: 200, rot: 0, scale: 1 });
    expect(evaluateCoreInstance(inst, 3)?.base).toEqual({ x: 100, y: 200, rot: 0, scale: 1 });
  });

  it('关键帧是相对存在起点的时间：clip t=1.5 对应局部 t=0.5', () => {
    const inst = one({
      motion: {
        base: {
          x: [
            { t: 0, v: 100 },
            { t: 1, v: 200 },
          ],
        },
      },
    });
    expect(evaluateCoreInstance(inst, 1.5)?.base.x).toBe(150);
    expect(evaluateCoreInstance(inst, 2)?.base.x).toBe(200);
  });

  it('没有关键帧时：骨姿态回落到实例静态 pose，缺省为 0', () => {
    const staticInst = one({ pose: { arm: 30, leg: -12 } });
    expect(evaluateCoreInstance(staticInst, 1.5)?.pose).toEqual({ arm: 30, leg: -12 });
    // 有骨轨道时以轨道为准；其他骨仍回落到静态 pose
    const mixed = one({
      pose: { arm: 30, leg: -12 },
      motion: { bones: { arm: [{ t: 0, v: 0 }, { t: 1, v: 60 }] } },
    });
    expect(evaluateCoreInstance(mixed, 1.5)?.pose).toEqual({ arm: 30, leg: -12 });
    expect(evaluateCoreInstance(mixed, 2)?.pose).toEqual({ arm: 60, leg: -12 });
  });

  it('基础变换四路与骨姿态同时过渡，各自数值不被对方改写', () => {
    const inst = one({
      motion: {
        base: {
          x: [
            { t: 0, v: 0 },
            { t: 1, v: 100 },
          ],
          y: [
            { t: 0, v: 0 },
            { t: 1, v: -40 },
          ],
          rot: [
            { t: 0, v: 0 },
            { t: 1, v: 90 },
          ],
          scale: [
            { t: 0, v: 1 },
            { t: 1, v: 2 },
          ],
        },
        bones: {
          arm: [
            { t: 0, v: 0 },
            { t: 1, v: 45 },
          ],
          leg: [
            { t: 0, v: 10 },
            { t: 1, v: 30 },
          ],
        },
      },
    });
    const mid = evaluateCoreInstance(inst, 1.5);
    expect(mid?.base).toEqual({ x: 50, y: -20, rot: 45, scale: 1.5 });
    expect(mid?.pose).toEqual({ arm: 22.5, leg: 20 });
    const end = evaluateCoreInstance(inst, 2);
    expect(end?.base).toEqual({ x: 100, y: -40, rot: 90, scale: 2 });
    expect(end?.pose).toEqual({ arm: 45, leg: 30 });
  });

  it('骨与基础旋转跨 ±180° 沿最短弧过渡，平移/缩放仍线性', () => {
    const inst = one({
      motion: {
        base: {
          x: [
            { t: 0, v: 0 },
            { t: 1, v: 100 },
          ],
          rot: [
            { t: 0, v: 170 },
            { t: 1, v: -170 },
          ],
        },
        bones: {
          arm: [
            { t: 0, v: -170 },
            { t: 1, v: 170 },
          ],
        },
      },
    });
    const mid = evaluateCoreInstance(inst, 1.5);
    expect(mid?.base.x).toBe(50);
    // 170 → -170 走 +20° 小弧，到中点 180°
    expect(mid?.base.rot).toBeCloseTo(180, 6);
    // -170 → 170 走 -20° 小弧，到中点 -180°
    expect(mid?.pose.arm).toBeCloseTo(-180, 6);
  });

  it('骨与基础变换的轨道可以错峰，互不拖累', () => {
    const inst = one({
      motion: {
        base: {
          x: [
            { t: 0, v: 0 },
            { t: 2, v: 100 },
          ],
        },
        bones: {
          arm: [
            { t: 0, v: 0 },
            { t: 0.5, v: 45, ease: 'hold' },
            { t: 2, v: 90 },
          ],
        },
      },
    });
    // 局部 t=0.5：骨已经转完 45°，基础 x 才走到 1/4（25）
    expect(evaluateCoreInstance(inst, 1.5)?.base.x).toBe(25);
    expect(evaluateCoreInstance(inst, 1.5)?.pose.arm).toBe(45);
    // 局部 t=1：基础 x 走到一半，骨在其后段 hold 于 45
    expect(evaluateCoreInstance(inst, 2)?.base.x).toBe(50);
    expect(evaluateCoreInstance(inst, 2)?.pose.arm).toBe(45);
    // 局部 t=2：两条轨道同时到达末帧
    expect(evaluateCoreInstance(inst, 3)?.base.x).toBe(100);
    expect(evaluateCoreInstance(inst, 3)?.pose.arm).toBe(90);
  });
});

describe('evaluateCoreInstance · 渐入渐出', () => {
  it('默认渐入 0→1、渐出当前→0，渐出到 0 后不再返回', () => {
    const inst = one({ existence: { at: 1, dur: 2, enter: { dur: 0.5 }, exit: { dur: 0.5 } } });
    expect(evaluateCoreInstance(inst, 1)?.alpha).toBe(0);
    expect(evaluateCoreInstance(inst, 1.25)?.alpha).toBeCloseTo(0.5, 6);
    expect(evaluateCoreInstance(inst, 1.5)?.alpha).toBe(1);
    expect(evaluateCoreInstance(inst, 2.5)?.alpha).toBe(1);
    expect(evaluateCoreInstance(inst, 2.75)?.alpha).toBeCloseTo(0.5, 6);
    expect(evaluateCoreInstance(inst, 3)).toBeNull();
  });

  it('显式 opacity 对覆盖默认', () => {
    const inst = one({
      existence: { at: 1, dur: 2, enter: { dur: 0.5, opacity: [0.2, 1] }, exit: { dur: 0.5, opacity: [1, 0.4] } },
    });
    expect(evaluateCoreInstance(inst, 1)?.alpha).toBeCloseTo(0.2, 6);
    expect(evaluateCoreInstance(inst, 2.75)?.alpha).toBeCloseTo(0.7, 6);
    // exit 显式落到 0.4 而非 0：到存在末尾仍算在场
    expect(evaluateCoreInstance(inst, 3)?.alpha).toBeCloseTo(0.4, 6);
  });

  it('渐入渐出不影响姿态采样', () => {
    const inst = one({
      existence: { at: 1, dur: 2, enter: { dur: 1 } },
      motion: {
        base: {
          x: [
            { t: 0, v: 0 },
            { t: 1, v: 100 },
          ],
        },
      },
    });
    expect(evaluateCoreInstance(inst, 1.5)?.base.x).toBe(50);
    expect(evaluateCoreInstance(inst, 1.5)?.alpha).toBeCloseTo(0.5, 6);
  });
});

describe('evaluateClipCore · 整段', () => {
  it('只返回在场实例，保留数组顺序（下标 0 = 最后层先画）', () => {
    const clip = clipOf([
      instanceOf({ id: 'B', existence: { at: 0, dur: 1 } }),
      instanceOf({ id: 'A', existence: { at: 0, dur: 3 } }),
      instanceOf({ id: 'C', existence: { at: 2.5, dur: 1 } }),
    ]);
    expect(evaluateClipCore(clip, 0.5).map((s) => s.id)).toEqual(['B', 'A']);
    expect(evaluateClipCore(clip, 2.6).map((s) => s.id)).toEqual(['A', 'C']);
    expect(evaluateClipCore(clip, 3.5).map((s) => s.id)).toEqual(['C']);
  });
});