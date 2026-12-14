// B3a · 工程快照：`sceneStore`（剪辑页 / 绘画台 / cam 页共读的**那一份**）
//
// 工程只有一份权威（文件）；内存里这份是只读快照，由 `dispatch.ts` 写、由 `loadScene` 换。
//
// 为什么在 host 根，而不是 `app/state.ts`：三个页面都要读它，住在 app 里就等于让
// paint / cam 反过来 import app——同级的页面之间不该有方向（与 `viewport.ts` 同一条理由）。
// 剪辑页自己的会话态（播放头、选中、坞开没开）仍然留在 `app/state.ts`，那一份不跨页。
import type { Scene } from './store/dispatch.ts';
import { createStore } from './store/createStore.ts';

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