// 时间轴拖拽的纯运算（不碰 DOM）：把「拖了多远（秒）」换成一次编辑结果。
//
// 抽出来的目的：拖左缘时"哪头钉住"、夹取边界、拖 ♦ 的吸附与撞邻帧，全部能被单测直接钉住；
// ClipTimeline 只负责把指针位移换成 deltaSec，再调这里、把结果交给 onPreview / onCommit。
import type { ClipCore, ClipInstance } from '../../contract/schema/clip-core.ts';
import { MIN_DUR, moveCorePoseKey, patchCoreExistence } from '../app/core-edit.ts';
import { roundT } from './clip-ops.ts';
import { laneBounds } from './clip-lanes.ts';
import { clamp, ticksOf } from './clip-scale.ts';

/** 把片段时长撑到至少 `end`（只延长不缩；拖过片尾时和「添加素材自动延长」同口径）。 */
const widenTo = (clip: ClipCore, end: number): ClipCore => {
  const duration = roundT(Math.max(clip.duration, end));
  return duration === clip.duration ? clip : { ...clip, duration };
};

/**
 * 拖块身：整段存在平移。最左夹在 0；往右拖过片尾**自动把 clip.duration 撑长**，不夹死、
 * 不悄悄写同值——块跟着指针走，尺子跟着变长。
 */
export function dragExistenceMove(clip: ClipCore, instance: ClipInstance, deltaSec: number): ClipCore {
  const bounds = laneBounds(clip, instance);
  let at = Math.max(0, roundT(instance.existence.at + deltaSec));
  if (bounds !== null) {
    const maxAt = bounds.nextAt === Infinity ? Infinity : Math.max(bounds.minAt, bounds.nextAt - instance.existence.dur);
    at = Math.min(Math.max(at, bounds.minAt), maxAt);
  }
  const widened = widenTo(clip, roundT(at + instance.existence.dur));
  return patchCoreExistence(widened, instance.id, { at });
}

/** 拖左缘：出生时刻变、消失时刻（右端）钉住，存在时长随动；夹在同轨左邻末端到右端 - MIN_DUR。 */
export function dragExistenceLeft(clip: ClipCore, instance: ClipInstance, deltaSec: number): ClipCore {
  const end = roundT(instance.existence.at + instance.existence.dur);
  const bounds = laneBounds(clip, instance);
  const minAt = Math.max(0, bounds?.minAt ?? 0);
  const at = clamp(roundT(instance.existence.at + deltaSec), minAt, Math.max(minAt, roundT(end - MIN_DUR)));
  return patchCoreExistence(clip, instance.id, { at, dur: roundT(end - at) });
}

/** 拖右缘：只改存在时长（最短 MIN_DUR）；同轨右邻处夹住，拖过片尾自动延长 clip.duration。 */
export function dragExistenceRight(clip: ClipCore, instance: ClipInstance, deltaSec: number): ClipCore {
  const bounds = laneBounds(clip, instance);
  let dur = Math.max(MIN_DUR, roundT(instance.existence.dur + deltaSec));
  if (bounds !== null && bounds.nextAt !== Infinity) {
    const maxDur = Math.max(MIN_DUR, bounds.nextAt - instance.existence.at);
    dur = Math.min(dur, maxDur);
  }
  const widened = widenTo(clip, roundT(instance.existence.at + dur));
  return patchCoreExistence(widened, instance.id, { dur });
}

/** 拖 ♦ 的吸附半径（像素）：比这更近就吸上去。 */
export const KEY_SNAP_PX = 6;

/**
 * 拖关键帧时能吸上去的候选时刻（存在块的局部秒）：块两端 0 / dur、以及标尺刻度落进块内的时刻。
 *
 * 不把"别的关键帧"当吸附目标：同一时刻只能有一个聚合关键帧，吸到邻帧上必然撞帧被拒；
 * 那个拒绝交给 moveCorePoseKey 抛出来当提示，而不是把两帧悄悄叠成一个。
 */
export function keySnapTargets(at: number, dur: number, duration: number, tickStep: number): number[] {
  const out: number[] = [0, dur];
  for (const tick of ticksOf(duration, tickStep)) {
    const local = roundT(tick - at);
    if (local > 0 && local < dur) out.push(local);
  }
  return out;
}

/** 把毛估的局部时刻吸到最近的候选（像素距离 ≤ snapPx）；没吸上原样返回（已由调用方夹在 [0, dur]）。 */
export function snapKeyTime(rawT: number, targets: readonly number[], pps: number, snapPx = KEY_SNAP_PX): number {
  let best: number | null = null;
  let bestPx = snapPx + 1e-9;
  for (const target of targets) {
    const px = Math.abs(target - rawT) * pps;
    if (px < bestPx) {
      bestPx = px;
      best = target;
    }
  }
  return best === null ? rawT : best;
}

/** 拖 ♦ 一步的纯运算：位移 → 夹在存在区间 → 吸附。返回新的局部时刻。 */
export function dragKeyTarget(
  clip: ClipCore,
  instance: ClipInstance,
  keyFrom: number,
  deltaSec: number,
  pps: number,
  tickStep: number,
  snapPx = KEY_SNAP_PX,
): number {
  const dur = instance.existence.dur;
  const raw = clamp(roundT(keyFrom + deltaSec), 0, dur);
  const targets = keySnapTargets(instance.existence.at, dur, clip.duration, tickStep);
  return snapKeyTime(raw, targets, pps, snapPx);
}

/**
 * 把局部时刻 from 的关键帧挪到 to（timeline 拖 ♦ 的落盘步骤）。
 *
 * `clip` 传当前（可能是上一帧预览过的）clip，`keyNow` 是这帧预览里关键帧当前所在的位置；
 * 撞到邻帧 / 越界时 moveCorePoseKey 抛 CoreEditError，由调用方接住当提示，不写半截状态。
 */
export function dragKeyTo(clip: ClipCore, instanceId: string, keyNow: number, to: number): ClipCore {
  return moveCorePoseKey(clip, instanceId, keyNow, to);
}