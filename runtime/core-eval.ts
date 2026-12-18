// 剪辑区核心求值：给定 ClipCore 与片段内时刻 t，算出这一刻在场实例的姿态。
//
// 求值顺序（与设计讨论定稿一致）：
//   1. 存在区间 gate：不在 [at, at+dur] 内 → 这一帧没有它；
//   2. 基础变换四路与每根骨的角度各自按自己的轨道采样（互不读取对方的数值）；
//   3. 渐入/渐出只改 alpha，不影响姿态；
//   4. 基础变换与骨姿态保持两个独立字段返回，由渲染层按固定顺序合成
//      （世界矩阵 = 基础变换矩阵 × 骨姿态矩阵），不在求值里提前揉成一份坐标。
import type { ClipCore, ClipInstance, CoreTrack, CoreTransform } from '../contract/schema/clip-core.ts';
import type { TrackKey } from '../contract/schema/clip-core.ts';
import { clamp01, eased, lerp, progressOf } from './time.ts';

const EPS = 1e-9;

/** 一个实例在时刻 t 的姿态读数。`base` 与 `pose` 是两条互不覆盖的结果，最终由渲染层相乘。 */
export interface CoreInstanceState {
  readonly id: string;
  readonly proto: string;
  /** 基础变换：平移 / 旋转 / 等比缩放。没有关键帧的通道回落到出生布局。 */
  readonly base: CoreTransform;
  /** 骨姿态：`骨id → 增量度`。没有轨道的骨回落到实例静态骨姿态（缺省 0）。 */
  readonly pose: Readonly<Record<string, number>>;
  /** 渐入/渐出后的透明度（0..1）。 */
  readonly alpha: number;
}

/**
 * 采一条通道在局部时刻 localT 的值。
 *
 * 规则：
 *   - 没有轨道/空轨道 → fallback（出生布局；骨为 0）；
 *   - 第一帧之前保持第一帧，最后一帧之后保持最后一帧；
 *   - 相邻两帧之间按起点帧的 ease 插值：linear / inOut / hold（hold = 保持起点值到下一帧）。
 */
export function sampleTrack(keys: readonly TrackKey[] | undefined, fallback: number, localT: number): number {
  if (keys === undefined || keys.length === 0) return fallback;
  const first = keys[0] as TrackKey;
  const last = keys[keys.length - 1] as TrackKey;
  if (localT <= first.t) return first.v;
  if (localT >= last.t) return last.v;
  for (let i = 0; i < keys.length - 1; i += 1) {
    const from = keys[i] as TrackKey;
    const to = keys[i + 1] as TrackKey;
    if (localT < from.t || localT >= to.t) continue;
    if (localT === from.t) return from.v;
    if (from.ease === 'hold') return from.v;
    const p = clamp01((localT - from.t) / (to.t - from.t));
    return lerp(from.v, to.v, eased(from.ease, p));
  }
  return last.v;
}

const baseOf = (instance: ClipInstance, localT: number): CoreTransform => {
  const initial = instance.placement;
  const base = instance.motion?.base;
  return {
    x: sampleTrack(base?.x, initial.x, localT),
    y: sampleTrack(base?.y, initial.y, localT),
    rot: sampleTrack(base?.rot, initial.rot, localT),
    scale: sampleTrack(base?.scale, initial.scale, localT),
  };
};

const poseOf = (instance: ClipInstance, localT: number): Record<string, number> => {
  const staticPose = instance.pose ?? {};
  const bones = instance.motion?.bones;
  const ids = new Set<string>([...Object.keys(staticPose), ...Object.keys(bones ?? {})]);
  const pose: Record<string, number> = {};
  for (const bone of Array.from(ids).sort()) {
    const track = bones?.[bone];
    const fallback = staticPose[bone] ?? 0;
    const value = track !== undefined ? sampleTrack(track, fallback, localT) : fallback;
    if (track !== undefined || value !== 0) pose[bone] = value;
  }
  return pose;
};

/** 两端渐入/渐出对 alpha 的影响。返回 null 表示渐出已经走到 0，这一帧不再在场。 */
const alphaOf = (instance: ClipInstance, localT: number): number | null => {
  const existence = instance.existence;
  let alpha = 1;
  const enter = existence.enter;
  if (enter !== undefined) {
    const p = progressOf(0, enter.dur, localT);
    alpha = lerp(enter.opacity?.[0] ?? 0, enter.opacity?.[1] ?? 1, p);
  }
  const exit = existence.exit;
  if (exit !== undefined) {
    const exitStart = existence.dur - exit.dur;
    if (localT >= exitStart - EPS) {
      const p = progressOf(exitStart, exit.dur, localT);
      const to = exit.opacity?.[1] ?? 0;
      alpha = lerp(exit.opacity?.[0] ?? alpha, to, p);
      if (p >= 1 - EPS && to <= 0) return null;
    }
  }
  return alpha;
};

/** 求单个实例在片段时刻 clipT 的状态；不在存在区间内（或渐出已到 0）返回 null。 */
export function evaluateCoreInstance(instance: ClipInstance, clipT: number): CoreInstanceState | null {
  const { at, dur } = instance.existence;
  if (clipT < at - EPS || clipT > at + dur + EPS) return null;
  const localT = Math.min(Math.max(clipT - at, 0), dur);
  const alpha = alphaOf(instance, localT);
  if (alpha === null) return null;
  return {
    id: instance.id,
    proto: instance.proto,
    base: baseOf(instance, localT),
    pose: poseOf(instance, localT),
    alpha,
  };
}

/**
 * 求整段在时刻 t 的画面实例列表。
 *
 * **返回顺序 = `clip.instances` 数组顺序 = 图层 z 序**：下标 0 在最后层（先画），越靠后越在前（后画盖住先画）。
 * 不按 id 排序——id 只是名字，不能决定谁盖谁。画布拾取倒序遍历即可"点中最前面的那个"。
 */
export function evaluateClipCore(clip: ClipCore, t: number): CoreInstanceState[] {
  const states: CoreInstanceState[] = [];
  for (const instance of clip.instances) {
    const state = evaluateCoreInstance(instance, t);
    if (state !== null) states.push(state);
  }
  return states;
}