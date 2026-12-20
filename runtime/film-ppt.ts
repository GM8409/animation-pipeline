// PPT 播放器的页内拍点模型：一个 clip 一页，点击/空格按关键帧变化自动推进。
//
// 口径（编译期预计算，播放器只消费数字）：
//   - 落到本页的静止态时刻 entryT = index>0 && transitionIn ? transitionIn.dur : 0；
//   - 页面拍点只认项目拍点表 project.beats：本页拍点只取落在本页的项目拍点（贴近拍点 ±0.06s 的关键帧
//     归到该拍，点击时刻取 max(拍点, 组内最后关键帧)）；没有 project.beats 或本页没有拍点时就是 0 拍，整段连播；
//   - 自动落拍只作为显式工具 `autoClipBeats(clip,index)`：收集实例 motion.base / motion.bones 的关键帧绝对时刻
//     existence.at + key.t，跳过 t=0 与 entryT 之前的转场窗口，<=0.08s 相邻时刻合并、丢弃无视觉变化的保持段；
//     编辑器点「自动补拍本段」时把结果写进 project.beats，PPT 计划本身不再隐式调用它；
//   - 循环拍点（BeatMarker.loop=true）：在它到同 clip 内下一拍（没有则片尾）之间产出循环区间 loops；
//     循环起止时刻始终保留为点击/停靠目标（即使视觉状态没变化），播放器到循环起点自动回绕，下一步可跳出；
//   - 与上一停点的视觉状态（base / pose / alpha / 可见实例）无变化的保持段目标丢弃；
//   - 字幕属于屏幕层，不参与画面与拍点。
import type { ClipCore } from '../contract/schema/clip-core.ts';
import type { Project } from '../contract/schema/project.ts';
import { coreKeyTimes } from '../contract/core-motion.ts';
import {
  BEAT_EPS,
  beatLoopRanges,
  beatRound,
  beatTimesInClip,
  normalizeBeatMap,
  nearestBeat,
} from './beat.ts';
import type { BeatLoopRange } from './beat.ts';
import { evaluateClipCore, shortestAngleDelta } from './core-eval.ts';
import type { CoreInstanceState } from './core-eval.ts';
import { isSubtitleInstance } from './subtitle.ts';

export interface PptPagePlan {
  /** 本页静止态对应的局部秒数（入口转场结束处；首页为 0）。 */
  readonly entryT: number;
  /** 依次点击/空格要停留的局部时刻（升序，均 > entryT）。 */
  readonly beats: readonly number[];
  /** 本页的循环区间（来自 project.beats 的循环拍点；没有循环拍点时省略该字段）。 */
  readonly loops?: readonly BeatLoopRange[];
}

const BEAT_MERGE_SEC = 0.08;
const STATE_EPS = 1e-3;
/** 关键帧距项目拍点不超过这个秒数，就归到该拍同一次点击（≈30fps 下 2 帧，容忍轻微手抖）。 */
export const PPT_BEAT_LINK_SEC = 0.06;

/** 本页静止态时刻：首页不吃 transitionIn；后续页取入口转场时长（夹到片段时长内）。 */
export function pptEntryTime(clip: ClipCore, index = 0): number {
  if (index <= 0) return 0;
  const dur = clip.transitionIn?.dur ?? 0;
  return Math.min(Math.max(dur, 0), clip.duration);
}

/** 片段内所有关键帧的绝对时刻（相对片段起点），升序；局部 t=0 是实例的起始姿态，不算动作拍点。 */
function keyTimesAt(clip: ClipCore): number[] {
  const out: number[] = [];
  for (const instance of clip.instances) {
    for (const localT of coreKeyTimes(instance)) {
      if (localT <= 1e-9) continue;
      out.push(instance.existence.at + localT);
    }
  }
  return out.sort((a, b) => a - b);
}

/** 过滤转场窗口后按 <=0.08s 聚类，返回每组最后一个时刻（夹到 duration）。 */
function mergeCloseTargets(rawTimes: readonly number[], clip: ClipCore, entryT: number): number[] {
  const targets: number[] = [];
  let groupStart: number | null = null;
  let groupLast = 0;
  const flush = (): void => {
    if (groupStart === null) return;
    const value = Math.min(groupLast, clip.duration);
    if (value > entryT + STATE_EPS) targets.push(value);
    groupStart = null;
  };
  for (const raw of rawTimes) {
    if (!Number.isFinite(raw)) continue;
    if (raw <= entryT + STATE_EPS || raw > clip.duration + STATE_EPS) continue;
    if (groupStart === null) {
      groupStart = raw;
      groupLast = raw;
      continue;
    }
    if (raw - groupStart <= BEAT_MERGE_SEC + 1e-9) {
      groupLast = raw;
    } else {
      flush();
      groupStart = raw;
      groupLast = raw;
    }
  }
  flush();
  return targets;
}

/**
 * 计算本页候选点击时刻（只认项目拍点）：
 *   - 点击时刻只认 localBeats 数组（本页 clip 的局部秒项目拍点，可为空）；
 *   - 贴近同一拍点的关键帧归组，目标 = max(拍点, 组内最后关键帧)；
 *   - 未贴拍点的关键帧不额外生成拍点，因此没有项目拍点的页面就是 0 拍。
 */
function clusterBeatTargets(clip: ClipCore, entryT: number, localBeats: readonly number[]): number[] {
  const rawTimes = keyTimesAt(clip);

  const beatSet = new Set<number>();
  for (const raw of localBeats) {
    if (!Number.isFinite(raw) || raw < -1e-6 || raw > clip.duration + 1e-6) continue;
    beatSet.add(Math.round(Math.min(Math.max(raw, 0), clip.duration) * 1e4) / 1e4);
  }
  const beats = [...beatSet].sort((a, b) => a - b);

  const aligned = new Map<number, number[]>();
  for (const time of rawTimes) {
    if (time <= entryT + STATE_EPS || time > clip.duration + STATE_EPS) continue;
    const near = nearestBeat(time, beats);
    if (near !== null && Math.abs(near.delta) <= PPT_BEAT_LINK_SEC + 1e-9) {
      const list = aligned.get(near.beat) ?? [];
      list.push(time);
      aligned.set(near.beat, list);
    }
  }

  const candidates: number[] = [];
  for (const [beat, list] of aligned) {
    // 若最后关键帧略晚于拍点，目标跟着关键帧走，保证求值时刻看得到变化；略早则停到拍点上等它走完。
    const lastKey = Math.max(...list);
    candidates.push(Math.min(Math.max(beat, lastKey), clip.duration));
  }
  candidates.sort((a, b) => a - b);
  return mergeCloseTargets(candidates, clip, entryT);
}

/** 字幕属于屏幕层：PPT 口径下完全不参与画面与拍点，先剥成只剩舞台实例的 clip。 */
const stageClipOf = (clip: ClipCore): ClipCore =>
  clip.instances.some((instance) => isSubtitleInstance(instance))
    ? { ...clip, instances: clip.instances.filter((instance) => !isSubtitleInstance(instance)) }
    : clip;

const angleDiff = (a: number, b: number): number => Math.abs(shortestAngleDelta(a, b));
const numDiff = (a: number, b: number): number => Math.abs(a - b);

function baseDiffers(a: CoreInstanceState, b: CoreInstanceState): boolean {
  return (
    numDiff(a.base.x, b.base.x) > STATE_EPS ||
    numDiff(a.base.y, b.base.y) > STATE_EPS ||
    numDiff(a.base.rot, b.base.rot) > STATE_EPS ||
    numDiff(a.base.scale, b.base.scale) > STATE_EPS
  );
}

function poseDiffers(a: Readonly<Record<string, number>>, b: Readonly<Record<string, number>>): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of keys) {
    if (angleDiff(a[key] ?? 0, b[key] ?? 0) > STATE_EPS) return true;
  }
  return false;
}

/** 两帧状态在肉眼可见范围内是否有差（忽略已淡出到 0 且不可见的实例）。 */
function statesDiffer(before: readonly CoreInstanceState[], after: readonly CoreInstanceState[]): boolean {
  const a = new Map(before.map((state) => [state.id, state] as const));
  const b = new Map(after.map((state) => [state.id, state] as const));
  const ids = new Set([...a.keys(), ...b.keys()]);
  for (const id of ids) {
    const sa = a.get(id);
    const sb = b.get(id);
    if (sa === undefined || sb === undefined) {
      const present = (sa ?? sb) as CoreInstanceState;
      if (present.alpha > STATE_EPS) return true;
      continue;
    }
    if (numDiff(sa.alpha, sb.alpha) > STATE_EPS) return true;
    if (baseDiffers(sa, sb) || poseDiffers(sa.pose, sb.pose)) return true;
  }
  return false;
}

/** 把循环区间的起止点并入点击目标；循环边界精确保留，不被 0.08s 聚类挪动或吞掉。 */
function ensureLoopTargets(
  targets: readonly number[],
  loops: readonly BeatLoopRange[],
  entryT: number,
  duration: number,
): number[] {
  if (loops.length === 0) return [...targets];
  const required = new Set<number>();
  for (const loop of loops) {
    if (loop.start > entryT + BEAT_EPS) required.add(beatRound(loop.start));
    if (loop.end > entryT + BEAT_EPS) required.add(Math.min(beatRound(loop.end), duration));
  }
  if (required.size === 0) return [...targets];
  const requiredList = [...required].sort((a, b) => a - b);
  const kept = targets.filter(
    (target) => !requiredList.some((requiredAt) => Math.abs(target - requiredAt) <= BEAT_MERGE_SEC + 1e-9),
  );
  const merged = [...kept, ...requiredList].sort((a, b) => a - b);
  const out: number[] = [];
  for (const target of merged) {
    if (
      !Number.isFinite(target) ||
      target <= entryT + STATE_EPS ||
      target > duration + STATE_EPS ||
      (out.length > 0 && Math.abs(out[out.length - 1]! - target) <= BEAT_EPS)
    ) {
      continue;
    }
    out.push(beatRound(Math.min(target, duration)));
  }
  return out;
}

/** 逐候选目标求值，丢弃相对上一停点视觉无变化的保持段空点击；循环强制停点即使无变化也保留。 */
function changedBeatTargets(
  stageClip: ClipCore,
  entryT: number,
  targets: readonly number[],
  required: ReadonlySet<number> = new Set(),
): number[] {
  const beats: number[] = [];
  let reference = evaluateClipCore(stageClip, entryT);
  for (const target of targets) {
    const state = evaluateClipCore(stageClip, target);
    const changed = statesDiffer(reference, state);
    if (!changed && !required.has(beatRound(target))) continue;
    beats.push(beatRound(target));
    reference = state;
  }
  return beats;
}

/**
 * 自动落拍（显式工具）：按本段关键帧时刻聚类 + 丢弃视觉无变化的保持段空点击，返回 clip 局部秒拍点。
 * 只在用户点「自动补拍本段」/ 生成拍点表时调用；PPT 播放计划（clipPptPlan / filmPptPlans）不隐式调用它。
 * 字幕属于屏幕层不参与；入口转场窗口内与实例局部 t=0 的起始帧不算拍点。
 */
export function autoClipBeats(clip: ClipCore, index = 0): number[] {
  const stageClip = stageClipOf(clip);
  const entryT = beatRound(pptEntryTime(stageClip, index));
  const targets = mergeCloseTargets(keyTimesAt(stageClip), stageClip, entryT);
  return changedBeatTargets(stageClip, entryT, targets);
}

/**
 * 计算一页的 PPT 拍点计划（只读 project.beats 换算出的 localBeats，不再有关键帧自动补拍）。
 * localBeats 是本页 clip 的局部绝对秒项目拍点（可为空数组 = 本页无拍点）；
 * localLoopBeats 是本页 clip 的局部循环拍点；循环拍点推出来的区间写入 loops。
 */
export function clipPptPlan(
  clip: ClipCore,
  index = 0,
  localBeats: readonly number[] = [],
  localLoopBeats: readonly number[] = [],
): PptPagePlan {
  const stageClip = stageClipOf(clip);
  const entryT = beatRound(pptEntryTime(stageClip, index));
  const loops: BeatLoopRange[] = [];
  for (const raw of beatLoopRanges(stageClip.duration, localBeats, localLoopBeats)) {
    const start = Math.max(raw.start, entryT);
    if (raw.end - start <= 1e-4) continue;
    loops.push({ start: beatRound(start), end: beatRound(raw.end) });
  }
  const roundedLoops = loops.map((loop) => ({ start: beatRound(loop.start), end: beatRound(loop.end) }));
  const targets = ensureLoopTargets(
    clusterBeatTargets(stageClip, entryT, localBeats),
    roundedLoops,
    entryT,
    stageClip.duration,
  );
  const required = new Set<number>();
  for (const loop of roundedLoops) {
    if (loop.start > entryT + BEAT_EPS) required.add(beatRound(loop.start));
    if (loop.end > entryT + BEAT_EPS) required.add(beatRound(loop.end));
  }
  const beats = changedBeatTargets(stageClip, entryT, targets, required);
  return roundedLoops.length > 0
    ? { entryT, beats, loops: roundedLoops }
    : { entryT, beats };
}

/** 整部片每页的 PPT 拍点计划：把 project.beats 全局拍点 / 循环拍点换算到各 clip 局部秒后逐页计算；没有拍点表就是 0 拍。 */
export function filmPptPlans(
  clips: readonly ClipCore[],
  project?: Pick<Project, 'beats'> | null,
): PptPagePlan[] {
  const markers = project?.beats === undefined ? [] : normalizeBeatMap(project.beats).beats;
  const global = markers.map((beat) => beat.at);
  const globalLoops = markers.filter((beat) => beat.loop === true).map((beat) => beat.at);
  let start = 0;
  return clips.map((clip, index) => {
    const local = beatTimesInClip(global, start, clip.duration);
    const localLoops = beatTimesInClip(globalLoops, start, clip.duration);
    start += clip.duration;
    return clipPptPlan(clip, index, local, localLoops);
  });
}