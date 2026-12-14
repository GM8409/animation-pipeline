// 剪辑页命令表（arch-4 G6）：可枚举、封闭，不在表里的就是“不存在”。
//
// 2026-12-13：从绘画台命令表里剥掉 `mode` / `key` / `select.bone` / 组展开。
// 剪辑页只认素材实例、行为块、播放头；没有“编辑素材”的命令可注册。
import { sceneStore } from '../scene-store.ts';
import { timelineStore } from './state.ts';
import type { ClipSelection } from './clip-session.ts';
import { EMPTY, select } from './clip-session.ts';

export type SessionCmd =
  | { readonly k: 'select'; readonly id: string | null; readonly additive?: boolean }
  | { readonly k: 'select.box'; readonly ids: readonly string[] }
  | { readonly k: 'select.clear' }
  | { readonly k: 'select.bid'; readonly bid: string | null }
  | { readonly k: 'seek'; readonly t: number }
  | { readonly k: 'play' }
  | { readonly k: 'pause' };

/** 整部片的总长（多段时是各段之和）。没有工程时为 0。 */
export function totalDuration(): number {
  const scene = sceneStore.get().scene;
  if (scene === null) return 0;
  return scene.clips.reduce((sum, clip) => sum + clip.duration, 0);
}

const clampT = (t: number): number => {
  const total = totalDuration();
  if (!Number.isFinite(t)) return 0;
  return Math.min(Math.max(t, 0), total);
};

/** 写选中：`selection` 与 `selectedId` 必须同一处更新，否则两处会漂。 */
const withSelection = (
  prev: ReturnType<typeof timelineStore.get>,
  next: ClipSelection,
): ReturnType<typeof timelineStore.get> => ({
  ...prev,
  selection: next,
  selectedId: next.shapes[0] ?? null,
  bid: keepBid(prev, next),
});

const sameSelection = (a: ClipSelection, b: ClipSelection): boolean =>
  a.shapes.length === b.shapes.length && a.shapes.every((id, index) => id === b.shapes[index]);

/** 换选中时清掉块选中：块属于某个实例，换了实例还留着旧 bid 只会显示空面板。 */
const keepBid = (prev: ReturnType<typeof timelineStore.get>, next: ClipSelection) =>
  sameSelection(prev.selection, next) ? prev.bid : null;

/** 会话命令的唯一入口。返回“要不要画面跟着动”，壳据此决定是否重画。 */
export function dispatchSession(cmd: SessionCmd): { readonly redraw: boolean } {
  switch (cmd.k) {
    case 'select':
      timelineStore.set((prev) => {
        const next = select(cmd.id, prev.selection, cmd.additive ?? false);
        return sameSelection(prev.selection, next) ? prev : withSelection(prev, next);
      });
      return { redraw: true };
    case 'select.box': {
      const next: ClipSelection = { shapes: [...cmd.ids] };
      timelineStore.set((prev) => (sameSelection(prev.selection, next) ? prev : withSelection(prev, next)));
      return { redraw: true };
    }
    case 'select.clear':
      timelineStore.set((prev) => (prev.selection === EMPTY && prev.bid === null ? prev : { ...withSelection(prev, EMPTY), bid: null }));
      return { redraw: true };
    case 'select.bid':
      timelineStore.set((prev) => (prev.bid === cmd.bid ? prev : { ...prev, bid: cmd.bid }));
      return { redraw: false };
    case 'seek':
      timelineStore.set((prev) => {
        const t = clampT(cmd.t);
        return prev.t === t ? prev : { ...prev, t };
      });
      return { redraw: true };
    case 'play':
      timelineStore.set((prev) => (prev.playing ? prev : { ...prev, playing: true }));
      return { redraw: true };
    case 'pause':
      timelineStore.set((prev) => (prev.playing ? { ...prev, playing: false } : prev));
      return { redraw: false };
  }
}
