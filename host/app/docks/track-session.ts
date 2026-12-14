// 时间轴坞的"会话"：拖块预览、拖播放头定位这两件都不进 store，也不进轨（轨必须零状态）。
//
// 抽成普通函数而不是 hook，是为了让坞的 hook 顺序不受早退影响：
// `clip === null` 时坞会直接返回一句空态，若把会话写成 hook 且放在早退之后，
// 段从"有"变"没有"（换工程、删段）那天 hook 数量会变，React 会炸。
import type { PointerEvent } from 'react';
import type { Clip } from '../../../contract/schema/clip.ts';
import { localOfPointer } from '../../components/widgets/scrub.ts';
import type { DragCommand } from '../../commands.ts';
import type { BehaviorPatch } from '../patch.ts';
import type { TrackBehavior } from '../../components/widgets/BehaviorTrack.tsx';

export interface TrackPreview {
  readonly bid: string;
  readonly at?: number;
  readonly dur?: number;
}

/** 拖动途中的临时样子（只用来画，不落盘）。 */
export function previewOf(command: DragCommand): TrackPreview {
  return command.type === 'drag.edge' ? { bid: command.bid, dur: command.dur } : { bid: command.bid, at: command.at };
}

/** 松手时那一条命令 → 只含改动的那半个 patch。 */
export function patchOf(command: DragCommand): BehaviorPatch {
  return command.type === 'drag.edge' ? { dur: command.dur } : { at: command.at };
}

/** 把预览盖到块上（`preview` 为空就原样返回，不 clone 整个数组）。 */
export function withPreview(behaviors: readonly TrackBehavior[], preview: TrackPreview | null): TrackBehavior[] {
  if (preview === null) return [...behaviors];
  return behaviors.map((behavior) =>
    preview.bid === behavior.bid ? { ...behavior, at: preview.at ?? behavior.at, dur: preview.dur ?? behavior.dur } : behavior,
  );
}

/**
 * 点/拖轨道空白处 = 定位播放头。
 *
 * 两个约定：
 *   1. 落在行为块上（`[data-bid]`）就不抢——那是拖块，不能一边拖块一边把播放头拽走；
 *   2. 按下时记在 `scrubbing.current` 上（ref，不用 state）：pointerdown 与紧随的 pointermove
 *      常在同一帧，走 state 时 move 读到的是上一帧的 false，"按住一拖"就只跳第一下。
 */
export function trackHandlers(args: {
  readonly clip: Clip;
  readonly pxPerSec: number;
  readonly scrubbing: { current: boolean };
  readonly onSeek?: (local: number) => void;
}) {
  const { clip, pxPerSec, scrubbing, onSeek } = args;
  const seekAt = (event: PointerEvent<HTMLElement>): void => {
    const left = event.currentTarget.getBoundingClientRect().left;
    onSeek?.(localOfPointer(event.clientX, left, pxPerSec, clip.duration));
  };
  return {
    onPointerDown: (event: PointerEvent<HTMLElement>): void => {
      if ((event.target as HTMLElement).closest('[data-bid]') !== null) return;
      scrubbing.current = true;
      event.currentTarget.setPointerCapture?.(event.pointerId);
      seekAt(event);
    },
    onPointerMove: (event: PointerEvent<HTMLElement>): void => {
      if (scrubbing.current) seekAt(event);
    },
    onPointerUp: (): void => {
      scrubbing.current = false;
    },
    onPointerCancel: (): void => {
      scrubbing.current = false;
    },
  };
}
