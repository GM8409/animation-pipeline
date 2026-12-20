// 剪辑区播放 / 逐拍 / 循环 / 时间推进的纯逻辑（不碰 React、不碰 DOM）。
// ClipShell 的播放状态机与 hooks 都复用这里，行为测试直接锁边界。
import {
  beatLoopRanges,
  beatLoopStep,
  beatTimesInClip,
  nextBeatTarget,
} from '../../runtime/beat.ts';
import type { BeatLoopRange } from '../../runtime/beat.ts';

export interface FrameAdvance {
  readonly next: number;
  /** 本帧结束后的逐拍目标（null = 已抵达 / 已清空）。 */
  readonly stopAt: number | null;
  readonly playing: boolean;
  /** true = 本帧后停止（到逐拍目标 / 到片尾），不再排下一帧。 */
  readonly done: boolean;
}

export interface FrameAdvanceInput {
  readonly current: number;
  readonly dt: number;
  readonly duration: number;
  readonly stopAt: number | null;
  readonly loopRanges: readonly BeatLoopRange[];
}

/**
 * 推进一帧播放头：
 * - 逐拍目标非空时优先判断是否抵达目标（到点清目标并暂停，忽略循环区间）；
 * - 普通播放按循环区间回绕；到片尾停住。
 */
export function advancePlaybackFrame(input: FrameAdvanceInput): FrameAdvance {
  const { current, dt, duration, stopAt, loopRanges } = input;
  if (stopAt !== null && current + dt >= stopAt - 1e-6) {
    return { next: stopAt, stopAt: null, playing: false, done: true };
  }
  const rawNext = current + dt;
  // 逐拍播放（stopAt 非空）忽略循环区间，能正常跳出；普通播放按循环拍点区间回绕。
  const stepped = stopAt !== null ? rawNext : beatLoopStep(loopRanges, current, rawNext);
  const next = Math.min(stepped, duration);
  if (next >= duration) {
    return { next: duration, stopAt, playing: false, done: true };
  }
  return { next, stopAt, playing: true, done: false };
}

export interface StepPlan {
  /** 需要落到的播放头时刻；undefined = 不改。 */
  readonly seekTo?: number;
  /** 需要写入的逐拍目标；undefined = 不改，null = 清空。 */
  readonly stopAt?: number | null;
  /** 需要写入的播放态；undefined = 不改。 */
  readonly playing?: boolean;
}

export interface StepPlanInput {
  readonly current: number;
  readonly duration: number;
  readonly beats: readonly number[];
  readonly steppingTarget: number | null;
  readonly playing: boolean;
}

/**
 * 逐拍播放（按钮 / Ctrl+Space）的状态转移：
 * - 无拍点 / 无时长 → null（不动）；
 * - 逐拍途中再按 = 跳拍：落到当前目标并继续播向下一拍；目标已是片尾则从 0 重算；
 * - 未在逐拍：从播放头找下一拍，已在片尾则从 0 重来；没在播放就启动播放。
 */
export function planStepPlay(input: StepPlanInput): StepPlan | null {
  const { current, duration, beats, steppingTarget, playing } = input;
  if (!(duration > 0) || beats.length === 0) return null;

  if (steppingTarget !== null) {
    if (steppingTarget >= duration - 1e-6) {
      const target = nextBeatTarget(0, beats, duration);
      return target === null ? { seekTo: 0 } : { seekTo: 0, stopAt: target };
    }
    const target = nextBeatTarget(steppingTarget, beats, duration);
    if (target === null) return { seekTo: steppingTarget, stopAt: null, playing: false };
    return { seekTo: steppingTarget, stopAt: target };
  }

  let base = current;
  let seekTo: number | undefined;
  if (base >= duration - 1e-6) {
    base = 0;
    seekTo = 0;
  }
  const target = nextBeatTarget(base, beats, duration);
  if (target === null) return seekTo === undefined ? null : { seekTo };
  return {
    ...(seekTo === undefined ? {} : { seekTo }),
    stopAt: target,
    ...(playing ? {} : { playing: true }),
  };
}

export interface ClipBeatTimeline {
  readonly beatTimes: readonly number[];
  readonly loopStarts: readonly number[];
  readonly loopRanges: readonly BeatLoopRange[];
}

export interface ClipBeatTimelineInput {
  readonly file: string | null;
  /** 片段时长（clip?.duration ?? meta[file]?.duration ?? 0）。 */
  readonly duration: number;
  /** 片段在成片时间轴上的起点（startOfClip(file)）。 */
  readonly clipStart: number;
  readonly filmBeats: readonly number[];
  readonly filmLoopStarts: readonly number[];
}

/** 当前片段范围内的拍点 / 循环拍点 / 循环区间（均为 clip 局部秒）。 */
export function clipBeatTimelineOf(input: ClipBeatTimelineInput): ClipBeatTimeline {
  const { file, duration, clipStart, filmBeats, filmLoopStarts } = input;
  if (file === null) return { beatTimes: [], loopStarts: [], loopRanges: [] };
  const beatTimes = beatTimesInClip(filmBeats, clipStart, duration);
  const loopStarts =
    duration > 0
      ? beatTimesInClip(filmLoopStarts, clipStart, duration).filter((beat) => beat < duration - 1e-4)
      : [];
  return {
    beatTimes,
    loopStarts,
    loopRanges: beatLoopRanges(duration, beatTimes, loopStarts),
  };
}

/** 某文件在成片时间轴上的起点秒数（全片未加载时先返回 0）。 */
export function clipStartOf(
  filmClips: readonly { readonly duration: number }[] | null,
  projectClips: readonly { readonly file: string }[],
  file: string | null,
): number {
  if (filmClips === null || file === null) return 0;
  let start = 0;
  for (let index = 0; index < projectClips.length; index += 1) {
    const entry = projectClips[index];
    if (entry === undefined) continue;
    if (entry.file === file) return start;
    start += filmClips[index]?.duration ?? 0;
  }
  return 0;
}