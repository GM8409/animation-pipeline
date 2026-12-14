// B3a · 剪辑页会话态（arch-4 G11「会话档」）：选中谁、播放头在哪、坞开没开
//
// 2026-12-13：剪辑页只留 `timelineStore` + `moveStatusStore`。`drawStore` / `rigStore`
// 是绘画台的页面状态，已经归回 `host/paint`；这里再持有它们就等于剪辑页还在管素材内部。
//
// 工程快照（`sceneStore`）不在这里：三个页面都读它，真源在 `host/scene-store.ts`。
import { createStore } from '../store/createStore.ts';
import type { ClipSelection } from './clip-session.ts';
import { EMPTY } from './clip-session.ts';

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