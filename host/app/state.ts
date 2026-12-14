// B3a · 剪辑页会话态（arch-4 G11「会话档」）：选中谁、播放头在哪、坞开没开
//
// 2026-12-13：剪辑页只留 `sceneStore` + `timelineStore`。`drawStore` / `rigStore`
// 是绘画台的页面状态，已经归回 `host/paint`；这里再持有它们就等于剪辑页还在管素材内部。
//
// 工程只有一份权威（文件），内存里那份是 `sceneStore` 的只读快照，
// 由 `dispatch.ts` 写、由 `loadScene` 换。
import type { Scene } from '../store/dispatch.ts';
import { createStore } from '../store/createStore.ts';
import type { ClipSelection } from './clip-session.ts';
import { EMPTY } from './clip-session.ts';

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

/** 剪辑页：选中实例、选中行为块、播放头、是否在播。 */
export interface TimelineState {
  /** 单选快照（旧坞还在用）；真源是 `selection`，两者由 `dispatchSession` 同时写。 */
  readonly selectedId: string | null;
  /** 选中的行为块（bid）。检查器的第三态：选块不等于选实例。 */
  readonly bid: string | null;
  readonly selection: ClipSelection;
  readonly t: number;
  readonly playing: boolean;
}

export const timelineStore = createStore<TimelineState>({
  selectedId: null,
  bid: null,
  selection: EMPTY,
  t: 0,
  playing: false,
});

/** 画布拖动那一支的回执：拖动发生在 `CanvasArea` 里的钩子上，工具栏在 `Editor` 里，
 *  两者不是同一份 hook 实例——把最后一句写进这个小 store，工具栏才看得到（否则拖失败是静默的）。 */
export const moveStatusStore = createStore<{ readonly text: string | undefined }>({ text: undefined });

export function setMoveStatus(text: string): void {
  moveStatusStore.set(() => ({ text }));
}
