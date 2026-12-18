// 剪辑时间轴的落轨布局：默认按并发自动排；拖拽落轨时把"鼠标最近的轨"作为首选，
// 其余块尽量留在原轨，避免一拖完全盘换位。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Behavior } from '../../../contract/schema/behavior.ts';
import type { Clip } from '../../../contract/schema/clip.ts';
import { packLanes, packLanesNear } from './timeline-lanes.ts';

interface PreferredLane {
  readonly clipId: string;
  readonly bid: string;
  readonly lane: number;
  readonly at: number;
}

const laneMapOf = (lanes: readonly (readonly Behavior[])[]): ReadonlyMap<string, number> => {
  const map = new Map<string, number>();
  lanes.forEach((items, lane) => items.forEach((behavior) => map.set(behavior.bid, lane)));
  return map;
};

export function useLaneLayout(clip: Clip | null): {
  readonly lanes: readonly (readonly Behavior[])[];
  readonly preferLane: (bid: string, lane: number, at: number) => void;
  readonly clearPreferred: () => void;
} {
  const clipId = clip?.id ?? '';
  const previousRef = useRef<{ readonly clipId: string; readonly laneOf: ReadonlyMap<string, number> } | null>(null);
  const [preferred, setPreferred] = useState<PreferredLane | null>(null);

  const active = useMemo(() => {
    if (preferred === null || preferred.clipId !== clipId || clip === null) return null;
    const behavior = clip.behaviors.find((item) => item.bid === preferred.bid);
    if (behavior === undefined || Math.abs(behavior.at - preferred.at) > 0.001) return null;
    return { bid: preferred.bid, lane: preferred.lane };
  }, [clip, clipId, preferred]);

  const previous = previousRef.current !== null && previousRef.current.clipId === clipId ? previousRef.current.laneOf : null;
  const lanes = useMemo<readonly (readonly Behavior[])[]>(() => {
    if (clip === null) return [];
    if (active === null && previous === null) return packLanes(clip.behaviors);
    return packLanesNear(clip.behaviors, { previous, preferred: active });
  }, [clip, active, previous]);

  useEffect(() => {
    if (clip === null) {
      previousRef.current = null;
      return;
    }
    previousRef.current = { clipId: clip.id, laneOf: laneMapOf(lanes) };
    if (preferred !== null && (active !== null || preferred.clipId !== clip.id)) setPreferred(null);
  }, [clip, lanes, active, preferred]);

  const preferLane = useCallback(
    (bid: string, lane: number, at: number) => {
      setPreferred({ clipId, bid, lane, at });
    },
    [clipId],
  );

  const clearPreferred = useCallback(() => setPreferred(null), []);

  return { lanes, preferLane, clearPreferred };
}