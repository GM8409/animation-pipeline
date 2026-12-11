// B4b · 摄像区的会话态（arch-4 G10：与 draw / timeline 各一棵树）
//
// **不 import `host/app/state.ts`**：摄像区一旦读绘画区的选中态，"删掉 cam、绘画区仍能跑"
// 这条可拆性判据就破了（arch-5 I2 第 5 条）。文档本身仍只有一份（`sceneStore`），这里只放
// "此刻在摄像区里正在干什么"：播放头、选中哪个关键帧、拖动中的临时矩形。
import type { Box } from '../../contract/types.ts';
import { createStore } from '../store/createStore.ts';

export interface CamState {
  /** 摄像区自己的播放头。与时间轴的 `t` 不共享：两边各看各的时刻。 */
  readonly t: number;
  readonly playing: boolean;
  /** 正在编辑的关键帧的 `at`；`null` = 还没选（首帧按 `keyAtOf` 落一个）。 */
  readonly keyAt: number | null;
  /** 拖动中的临时视口（世界单位）。**不进文档**，松手才走命令落盘。 */
  readonly drag: Box | null;
}

export const camStore = createStore<CamState>({ t: 0, playing: false, keyAt: null, drag: null });
