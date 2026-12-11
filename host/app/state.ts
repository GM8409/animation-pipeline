// B3a · 会话态（arch-4 G11「会话档」）：选中谁、播放头在哪、坞开没开
//
// **四棵树分开放**（G10 第 1 条 + 待确定点 2）：`draw` / `rig` / `timeline` 各一个 store。
// 堆成一个 `AppState` 时，"改选中"会把"改绘制层"的订阅者一起叫醒，性能账先不说，
// 可拆性测试也会变成"结构编过了但语义错了"。
//
// 这里不许出现工程数据：工程只有一份权威（文件），内存里那份是 `sceneStore` 的只读快照，
// 由 `dispatch.ts` 写、由 `loadScene` 换。
import type { Scene } from '../store/dispatch.ts';
import { createStore } from '../store/createStore.ts';
import type { Mode, Selection } from './session.ts';
import { EMPTY } from './session.ts';

/** 工程快照。只允许 loadScene / postDoc 两处调用 set；坞里只读。 */
export interface SceneState {
  readonly scene: Scene | null;
  readonly root: string | null;
  readonly loading: boolean;
  readonly error: string | null;
  /**
   * 每份文件的版本（`/scene` 给、每次 `/op` 成功后换一个）。`postDoc` 的 `base` 就是它：
   * 两次编辑之间别处改过这个文件，writer 会 409，而不是把别人的改动悄悄盖掉。
   */
  readonly hashes: Readonly<Record<string, string>>;
}

export const sceneStore = createStore<SceneState>({
  scene: null,
  root: null,
  loading: false,
  error: null,
  hashes: {},
});

/** 绘画区：当前图层（B6 才填内容；现在只占住"哪棵树"这件事）。 */
export interface DrawState {
  readonly layer: string | null;
}

export const drawStore = createStore<DrawState>({ layer: null });

/** 骨架区：当前选中的骨。改骨 = 选中，不是改工程。 */
export interface RigState {
  readonly bone: string | null;
}

export const rigStore = createStore<RigState>({ bone: null });

/** 编排区：三态、选中集合、播放头、是否在播。 */
export interface TimelineState {
  /** 单选快照（旧坞还在用）；真源是 `selection`，两者由 `dispatchSession` 同时写。 */
  readonly selectedId: string | null;
  /** 选中的行为块（bid）。检查器的第三态：选块不等于选实例。 */
  readonly bid: string | null;
  readonly mode: Mode;
  readonly selection: Selection;
  /** 绑定拾取（B8c2，draw 的 `bindPick`）：非空时下一次点实例 = 把它绑到这些骨上，不改选中。 */
  readonly bindPick: { readonly bones: readonly string[] } | null;
  readonly t: number;
  readonly playing: boolean;
}

export const timelineStore = createStore<TimelineState>({
  selectedId: null,
  bid: null,
  mode: 'object',
  selection: EMPTY,
  bindPick: null,
  t: 0,
  playing: false,
});
