// 未落帧预览姿态 + 显式「打关键帧」的纯运算：
// 没有关键帧时改姿态不写 clip；点按钮才把有效姿态整体落成这一帧的键帧。
import { describe, expect, it } from 'vitest';
import type { ClipCore, ClipInstance } from '../../contract/schema/clip-core';
import { coreKeyChannels, coreKeyTimes } from '../../contract/core-motion';
import { evaluateCoreInstance } from '../../runtime/core-eval';
import {
  hasKeyframeAt,
  localTimeOf,
  pendingAt,
  pendingBaseEdit,
  pendingBoneEdit,
  pinPoseKey,
} from '../../host/clip/clip-pose';
import { cardProto } from '../support/fixtures';

const proto = cardProto('card');

function clipWith(motion?: ClipInstance['motion']): ClipCore {
  const instance: ClipInstance = {
    id: 'card',
    proto: 'card',
    existence: { at: 0.5, dur: 2 },
    placement: { x: 960, y: 540, rot: 0, scale: 1 },
    ...(motion === undefined ? {} : { motion }),
  };
  return { id: 'intro', duration: 5, exit: { kind: 'cut' }, instances: [instance] };
}

describe('localTimeOf / hasKeyframeAt / pendingAt', () => {
  it('局部时刻取相对出生并夹在存在区间里', () => {
    const instance = clipWith().instances[0]!;
    expect(localTimeOf(instance, 1.25)).toBe(0.75);
    expect(localTimeOf(instance, 0)).toBe(0);
    expect(localTimeOf(instance, 9)).toBe(2);
  });

  it('hasKeyframeAt 只认真正落在这一时刻的键帧', () => {
    const instance = clipWith({ base: { x: [{ t: 0, v: 960 }] } }).instances[0]!;
    expect(hasKeyframeAt(instance, 0)).toBe(true);
    expect(hasKeyframeAt(instance, 0.5)).toBe(false);
  });

  it('pendingAt 只匹配同一个实例 + 同一个局部时刻', () => {
    const pending = { instanceId: 'card', localT: 0.5, base: { x: 1, y: 2, rot: 0, scale: 1 }, bones: {} };
    expect(pendingAt(pending, 'card', 0.5)).toBe(pending);
    expect(pendingAt(pending, 'other', 0.5)).toBeNull();
    expect(pendingAt(pending, 'card', 0.75)).toBeNull();
    expect(pendingAt(null, 'card', 0.5)).toBeNull();
  });
});

describe('pendingBaseEdit / pendingBoneEdit', () => {
  it('连续改不同通道会合并进同一份预览，且不碰原 clip', () => {
    const clip = clipWith();
    const instance = clip.instances[0]!;
    const fallback = instance.placement;
    const first = pendingBaseEdit(null, instance, 0.25, { x: 1000 }, fallback);
    expect(first.base).toEqual({ x: 1000, y: 540, rot: 0, scale: 1 });
    const second = pendingBaseEdit(first, instance, 0.25, { rot: 15 }, fallback);
    expect(second.base).toEqual({ x: 1000, y: 540, rot: 15, scale: 1 });
    expect(clip.instances[0]!.motion).toBeUndefined();
  });

  it('改骨角度保留预览里的基础变换，并只覆盖改过的骨', () => {
    const instance = clipWith().instances[0]!;
    const base = pendingBaseEdit(null, instance, 0.25, { scale: 1.5 }, instance.placement);
    const withBone = pendingBoneEdit(base, instance, 0.25, 'root', 45, instance.placement);
    expect(withBone.base.scale).toBe(1.5);
    expect(withBone.bones).toEqual({ root: 45 });
  });
});

describe('pinPoseKey · 显式落帧', () => {
  it('把预览的基础变换 + 骨角度整体写成 localT 这一帧（含原型全部骨）', () => {
    const clip = clipWith();
    const instance = clip.instances[0]!;
    const pending = {
      instanceId: 'card',
      localT: 0.25,
      base: { x: 1010, y: 520, rot: 30, scale: 1.4 },
      bones: { root: 20 },
    };
    const { clip: next, localT } = pinPoseKey(clip, instance, proto, 0.25, pending);
    expect(localT).toBe(0.25);
    expect(coreKeyTimes(next.instances[0]!)).toEqual([0.25]);
    const channels = coreKeyChannels(next.instances[0]!, 0.25);
    expect(channels.find((c) => c.label === 'x')?.v).toBe(1010);
    expect(channels.find((c) => c.label === 'rot')?.v).toBe(30);
    expect(channels.find((c) => c.label === 'root')?.v).toBe(20);
    // 原 clip 不变：点按钮之前没有偷偷写帧。
    expect(clip.instances[0]!.motion).toBeUndefined();
  });

  it('实例一个关键帧都没有时：pinPoseKey 从 placement 落第一帧（含原型全部骨 0°）', () => {
    const clip = clipWith();
    const instance = clip.instances[0]!;
    const { clip: next } = pinPoseKey(clip, instance, proto, 0.4, null);
    expect(coreKeyTimes(next.instances[0]!)).toEqual([0.4]);
    const channels = coreKeyChannels(next.instances[0]!, 0.4);
    expect(channels.find((c) => c.label === 'x')?.v).toBe(960);
    expect(channels.find((c) => c.label === 'y')?.v).toBe(540);
    expect(channels.find((c) => c.label === 'scale')?.v).toBe(1);
    expect(channels.find((c) => c.label === 'root')?.v).toBe(0);
  });

  it('实例一个关键帧都没有但带静态 pose 时：打第一帧把静态骨姿态一起快照进去', () => {
    const base = clipWith();
    const instance: ClipInstance = { ...base.instances[0]!, pose: { root: 25 } };
    const clip: ClipCore = { ...base, instances: [instance] };
    const { clip: next } = pinPoseKey(clip, instance, proto, 0.2, null);
    const channels = coreKeyChannels(next.instances[0]!, 0.2);
    expect(channels.find((c) => c.label === 'root')?.v).toBe(25);
  });

  it('没有预览时：按当前轨道求值结果落帧（含插值出来的 base 与骨）', () => {
    const clip = clipWith({
      base: {
        x: [
          { t: 0, v: 960 },
          { t: 2, v: 1200 },
        ],
      },
      bones: {
        root: [
          { t: 0, v: 10 },
          { t: 2, v: 30 },
        ],
      },
    });
    const instance = clip.instances[0]!;
    const state = evaluateCoreInstance(instance, 0.5 + 1)!;
    expect(state.base.x).toBe(1080);
    expect(state.pose.root).toBe(20);
    const { clip: next } = pinPoseKey(clip, instance, proto, 1, null);
    expect(coreKeyTimes(next.instances[0]!)).toEqual([0, 1, 2]);
    const channels = coreKeyChannels(next.instances[0]!, 1);
    expect(channels.find((c) => c.label === 'x')?.v).toBe(1080);
    expect(channels.find((c) => c.label === 'root')?.v).toBe(20);
  });
});