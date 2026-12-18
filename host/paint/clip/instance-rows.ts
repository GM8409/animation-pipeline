// 时间轴「实例 = 存在容器」的排布模型。
//
// 旧时间轴把所有行为块按"并发槽位"混排：同一实例的出现、移动、打字被拆到互不相干的轨里，
// 容器根本装不下它们。这里改成每个实例一行：一条存在块（`appear`，at/dur = 存在区间）+
// 容器内按时间叠放的动作段；并行动作在容器内再分子行（`rows`），仍然属于同一个存在。
import type { Clip } from '../../../contract/schema/clip.ts';
import type { Behavior } from '../../../contract/schema/behavior.ts';
import { existenceOf, isExistence } from '../../../contract/life.ts';
import type { FadeParams } from '../../../contract/schema/verbs.ts';
import { packLanes } from './timeline-lanes.ts';

/** 单行存在容器高 = 轨道槽 26px；多一条并行动作往下加 14px（动作线始终整体垂直居中）。 */
export const LIFE_ROW_H = 26;
export const LIFE_SUB_H = 14;
export const LIFE_ACTION_H = 12;
export const LIFE_STACK_PAD = 7;

export interface LifeAction {
  readonly behavior: Behavior;
  /** 容器内子行号（0 起）。 */
  readonly row: number;
}

export interface InstanceRow {
  readonly id: string;
  readonly anchor: Behavior | null;
  /** 显示用存在区间；carry 进来且本段没有存在块时整段都在。 */
  readonly start: number;
  readonly end: number;
  readonly duration: number;
  readonly enter: FadeParams | null;
  readonly exit: FadeParams | null;
  readonly actions: readonly LifeAction[];
  readonly subRows: number;
  /** 容器高度（px）。 */
  readonly height: number;
}

export function rowsOf(clip: Clip): InstanceRow[] {
  const ids: string[] = [];
  const groups = new Map<string, Behavior[]>();
  for (const behavior of clip.behaviors) {
    let list = groups.get(behavior.id);
    if (list === undefined) {
      list = [];
      groups.set(behavior.id, list);
      ids.push(behavior.id);
    }
    list.push(behavior);
  }
  const rows: InstanceRow[] = [];
  for (const id of ids) {
    const own = groups.get(id) ?? [];
    const anchor = own.find((behavior) => isExistence(behavior)) ?? null;
    const life = anchor === null ? null : existenceOf(anchor);
    const actionsRaw = own
      .filter((behavior) => !isExistence(behavior) && behavior.action !== 'vanish')
      .sort((a, b) => a.at - b.at || (a.bid < b.bid ? -1 : a.bid > b.bid ? 1 : 0));
    if (anchor === null && actionsRaw.length === 0) continue;
    const packed = packLanes(actionsRaw.map((behavior) => ({ bid: behavior.bid, at: behavior.at, dur: behavior.dur })));
    const rowOf = new Map<string, number>();
    packed.forEach((lane, index) => lane.forEach((item) => rowOf.set(item.bid, index)));
    const actions: LifeAction[] = actionsRaw.map((behavior) => ({ behavior, row: rowOf.get(behavior.bid) ?? 0 }));
    const subRows = Math.max(0, packed.length);
    const start = life?.start ?? 0;
    const end = life?.end ?? clip.duration;
    const height = subRows === 0 ? LIFE_ROW_H : Math.max(LIFE_ROW_H, LIFE_STACK_PAD * 2 + subRows * LIFE_ACTION_H + (subRows - 1) * 2);
    rows.push({
      id,
      anchor,
      start,
      end,
      duration: end - start,
      enter: life?.enter ?? null,
      exit: life?.exit ?? null,
      actions,
      subRows,
      height,
    });
  }
  return rows;
}

/** 选中某个块时，它属于哪一条存在行。 */
export function rowOfBid(rows: readonly InstanceRow[], bid: string | null): InstanceRow | null {
  if (bid === null) return null;
  return (
    rows.find(
      (row) =>
        row.anchor?.bid === bid ||
        row.actions.some((action) => action.behavior.bid === bid),
    ) ?? null
  );
}

/** 拖动中的临时几何：存在容器整体/左右缘，或容器内一条动作段。 */
export type TimelinePreview =
  | {
      readonly kind: 'life';
      readonly id: string;
      readonly anchorBid: string;
      readonly start: number;
      readonly end: number;
      /** 整体平移：动作段一起跟手；改左右缘：动作段按新边界裁剪预览。 */
      readonly shift: boolean;
    }
  | { readonly kind: 'action'; readonly bid: string; readonly at?: number; readonly dur?: number };

/** 把拖拽预览叠到行上（不写盘；松手后由 clip 快照接管，避免闪回）。 */
export function withLifePreview(rows: readonly InstanceRow[], preview: TimelinePreview | null): InstanceRow[] {
  if (preview === null) return [...rows];
  if (preview.kind === 'action') {
    return rows.map((row) => {
      let hit = false;
      const actions = row.actions.flatMap((action) => {
        if (action.behavior.bid !== preview.bid) return [action];
        hit = true;
        const at = preview.at ?? action.behavior.at;
        const dur = preview.dur ?? action.behavior.dur;
        const fit = clampPreview(action.behavior, at, dur, row.start, row.end);
        if (fit === null) return [];
        return [{ ...action, behavior: { ...action.behavior, at: fit.at, dur: fit.dur } }];
      });
      return hit ? { ...row, actions } : row;
    });
  }
  return rows.map((row) => {
    if (row.id !== preview.id) return row;
    const start = preview.start;
    const end = Math.max(start + 0.0001, preview.end);
    const duration = end - start;
    if (preview.shift) {
      const delta = start - row.start;
      const actions = row.actions.map((action) => ({
        ...action,
        behavior: { ...action.behavior, at: action.behavior.at + delta },
      }));
      return { ...row, start, end, duration, actions };
    }
    const actions = row.actions.flatMap((action) => {
      const fit = clampPreview(action.behavior, action.behavior.at, action.behavior.dur, start, end);
      if (fit === null) return [];
      return [{ ...action, behavior: { ...action.behavior, at: fit.at, dur: fit.dur } }];
    });
    return { ...row, start, end, duration, actions };
  });
}

const clampPreview = (
  behavior: Behavior,
  at: number,
  dur: number,
  start: number,
  end: number,
): { readonly at: number; readonly dur: number } | null => {
  const lo = Math.max(at, start);
  const hi = Math.min(at + dur, end);
  if (hi - lo <= 1e-6) return null;
  return { at: lo, dur: hi - lo };
};