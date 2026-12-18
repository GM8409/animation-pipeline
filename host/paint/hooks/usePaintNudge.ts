// 方向键微移的宿主侧接线（M3-08）：步长、视图缩放、落哪条写盘。
//
// 步长只活在内存（draw 也没持久化 `#stepPx`）；缩放从画布经 `scaleRef` 回填，
// 因为"1px 步长"是屏幕像素，必须除以当前视图缩放才是素材单位。
import { useCallback, useRef, useState } from 'react';
import type { FigProto } from '../../../contract/fig-types.ts';
import type { PartEdit } from '../../../runtime/interpreters/fig-part.ts';
import type { Pose } from '../../../runtime/interpreters/fig-frames.ts';
import { nudgeBoxesOf, nudgeDeltaOf, nudgePointsOf, nudgeStepOf } from '../ops/paint-nudge.ts';

export interface NudgeDeps {
  readonly proto: FigProto | null;
  readonly pose: Pose;
  /** 编辑态：移点（`point` / `point2`）；对象态：移选中实例。 */
  readonly edit: boolean;
  readonly selParts: readonly string[];
  readonly part: string | null;
  readonly point: number | null;
  readonly point2: number | null;
  /** 编辑态多选点全集（框选可超两点）；缺省退回 point / point2。 */
  readonly points?: readonly number[];
  readonly apply: (edit: PartEdit) => void;
}

export interface NudgeHandle {
  readonly step: number;
  readonly setStep: (next: number) => void;
  /** 画布回填的视图缩放（屏幕 px → 素材单位用）。 */
  readonly scaleRef: { current: number };
  /** 方向键：`dxPx / dyPx` 是屏幕像素（±step）。 */
  readonly nudge: (dxPx: number, dyPx: number) => void;
}

export function usePaintNudge(deps: NudgeDeps): NudgeHandle {
  const [step, setStepRaw] = useState(1);
  const scaleRef = useRef(1);
  const setStep = useCallback((next: number): void => setStepRaw(nudgeStepOf(next)), []);
  const nudge = useCallback(
    (dxPx: number, dyPx: number): void => {
      if (deps.proto === null) return;
      const [dx, dy] = nudgeDeltaOf(dxPx, dyPx, scaleRef.current);
      const indices = [...new Set(deps.points ?? [deps.point, deps.point2].filter((index): index is number => index !== null))];
      // 编辑态只移点（没选点就不动）；对象态才移实例——两态不互相兜底。
      const edit = deps.edit
        ? nudgePointsOf(deps.proto, deps.part, indices, dx, dy)
        : nudgeBoxesOf(deps.proto, deps.selParts, deps.pose, dx, dy);
      if (edit !== null) deps.apply(edit);
    },
    [deps],
  );
  return { step, setStep, scaleRef, nudge };
}
