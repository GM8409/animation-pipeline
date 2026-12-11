// B6a · 命令表（arch-4 G6 / G12 新口径）：可枚举、封闭，不在表里的就是"不存在"
//
// 两类，分清楚再动手：
//   · **会话命令**（`select` / `mode` / `seek` / `play` / `pause`）只改会话态，不碰文件——
//     选中某条实例不该产生一次写盘，也不该被 undo 撤掉（G11 会话档）；
//   · **工程命令**（B6b 的 `ins.move` / `ins.scale` / `ins.rotate`）最终都走 `postDoc`。
//
// 选中只有一个真源 `selection`；`selectedId` 是给旧坞的派生快照，同一处写。
import { sceneStore, timelineStore } from './state.ts';
import type { Mode, Selection } from './session.ts';
import { EMPTY, expandGroups, nextMode, selectGrouped } from './session.ts';

/** 组表为空时的常量：`expandGroups` 见到空表原样返回，省掉每次点选一个 Map。 */
const NO_GROUPS: ReadonlyMap<string, readonly string[]> = new Map();

export type SessionCmd =
  | { readonly k: 'select'; readonly id: string | null; readonly additive?: boolean }
  | { readonly k: 'select.box'; readonly ids: readonly string[] }
  | { readonly k: 'select.clear' }
  | { readonly k: 'select.bid'; readonly bid: string | null }
  | { readonly k: 'select.bone'; readonly id: string; readonly bone: string | null }
  | { readonly k: 'bind.start'; readonly bones?: readonly string[] }
  | { readonly k: 'bind.cancel' }
  | { readonly k: 'mode'; readonly mode: Mode }
  | { readonly k: 'key'; readonly key: 'tab' | 'escape' | '1' | '2' | '3' }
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

/**
 * 写选中：`selection` 与 `selectedId` 必须同一处更新，否则两处会漂。
 *
 * `selectedId` 是"检查器盯谁"的派生快照，回退到 `bones[0].instance`：骨架态选中的是骨，
 * 对象态选中集可以一直是空的（draw 的 `shapeId` 在骨架态也不变），但坞要知道
 * "这根骨属于哪个实例的原型"——那只能从 bones 里拿。
 */
const withSelection = (
  prev: ReturnType<typeof timelineStore.get>,
  next: Selection,
): ReturnType<typeof timelineStore.get> => ({
  ...prev,
  selection: next,
  selectedId: next.shapes[0] ?? next.bones[0]?.instance ?? null,
  bid: keepBid(prev, next),
});

const sameSelection = (a: Selection, b: Selection): boolean =>
  a.shapes.length === b.shapes.length &&
  a.shapes.every((id, index) => id === b.shapes[index]) &&
  a.bones.length === b.bones.length;

/**
 * 换选中时清掉块选中：块属于某个实例，换了实例还留着旧 bid，
 * 检查器会拿一个不在当前实例里的 bid 去查行为（查不到就只能显示空面板）。
 */
const keepBid = (prev: ReturnType<typeof timelineStore.get>, next: Selection) =>
  sameSelection(prev.selection, next) ? prev.bid : null;

/** 会话命令的唯一入口。返回"要不要画面跟着动"，壳据此决定是否重画。 */
export function dispatchSession(cmd: SessionCmd): { readonly redraw: boolean } {
  switch (cmd.k) {
    case 'select': {
      // 选中是语义、指针是交互（R10）：这里只认 id 与"加不加选"。
      // 组展开放在这一层：`select` 是纯集合运算，不知道"组"是什么（draw 的 `replaceSelection` 同构）。
      timelineStore.set((prev) => {
        const groups = sceneStore.get().scene?.groups ?? NO_GROUPS;
        const next = selectGrouped(cmd.id, prev.selection, cmd.additive ?? false, prev.mode, groups);
        return sameSelection(prev.selection, next) ? prev : withSelection(prev, next);
      });
      // 编辑态的作用域就是"选中的那个"：选中变了，可见面跟着变。
      return { redraw: timelineStore.get().mode !== 'object' };
    }
    case 'select.box': {
      timelineStore.set((prev) => {
        const groups = sceneStore.get().scene?.groups ?? NO_GROUPS;
        const next: Selection = { shapes: [...expandGroups(prev.mode, cmd.ids, groups)], bones: [] };
        return sameSelection(prev.selection, next) ? prev : withSelection(prev, next);
      });
      return { redraw: timelineStore.get().mode !== 'object' };
    }
    case 'select.clear':
      timelineStore.set((prev) => (prev.selection === EMPTY && prev.bid === null ? prev : { ...withSelection(prev, EMPTY), bid: null }));
      return { redraw: timelineStore.get().mode !== 'object' };
    case 'select.bid':
      // 选块不改可见面（骨架态仍按 mode 收窄），只换检查器显示哪一格。
      timelineStore.set((prev) => (prev.bid === cmd.bid ? prev : { ...prev, bid: cmd.bid }));
      return { redraw: false };
    case 'select.bone':
      // 骨架态选骨（B8c1）：**只动 `bones`，不动 `shapes`**。draw 的 `selectBone` 也不改
      // `shapeId`（`test_instances_are_not_selectable_until_bind_pick` 断言骨架态点实例后
      // `shapeId is None`）；把实例塞进对象态选中集，就等于骨架态偷偷做了一次对象态选中。
      // 检查器要拿"这根骨属于哪个原型"，走 `selectedId` 的回退（见 `withSelection`）。
      timelineStore.set((prev) => {
        const next: Selection = {
          shapes: prev.selection.shapes,
          bones: cmd.bone === null ? [] : [{ instance: cmd.id, bone: cmd.bone }],
        };
        return { ...withSelection(prev, next), bid: null };
      });
      return { redraw: true };
    case 'bind.start':
      // draw 的 `#objBind`：把"选中的骨"记进 pick，下一次点实例就是绑（`bindPick.bones == [bone]`）。
      // 没给 bones 就取当前选中的骨；一根骨都没选就什么都不做——没有"绑到哪"的问题不成立。
      timelineStore.set((prev) => {
        const bones = cmd.bones ?? prev.selection.bones.map((bone) => bone.bone);
        if (bones.length === 0) return prev;
        return { ...prev, bindPick: { bones: [...new Set(bones)] } };
      });
      return { redraw: true };
    case 'bind.cancel':
      // 进/退 pick 只换光标与候选高亮，帧不变；`redraw` 是为了把十字光标换掉。
      timelineStore.set((prev) => (prev.bindPick === null ? prev : { ...prev, bindPick: null }));
      return { redraw: true };
    case 'mode':
      timelineStore.set((prev) => (prev.mode === cmd.mode ? prev : { ...prev, mode: cmd.mode }));
      return { redraw: true };
    case 'key': {
      const mode = nextMode(timelineStore.get().mode, cmd.key);
      timelineStore.set((prev) => (prev.mode === mode ? prev : { ...prev, mode }));
      return { redraw: true };
    }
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
