// B3b · 命令表（arch-4 G6）：可枚举、封闭，不在表里的就是"不存在"
//
// 两类，分清楚再动手：
//   · **会话命令**（`select` / `seek` / `play` / `pause`）只改会话态，不碰文件——
//     选中某条实例不该产生一次写盘，也不该被 undo 撤掉（G11 会话档）；
//   · **工程命令**（`drag.edge` / `hand.<action>`）最终都走 `postDoc`，b 段只留类型。
//
// b 段只实现会话命令。工程命令的入口在 c 段（坞里改数值）接进来——那时才需要
// "整份文档 + base 哈希"，现在把半截的写盘通道先摆出来，只会诱人绕过 dispatch。
import { sceneStore, timelineStore } from './state.ts';

export type SessionCmd =
  | { readonly k: 'select'; readonly id: string | null }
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

/** 会话命令的唯一入口。返回"要不要画面跟着动"，壳据此决定是否重画。 */
export function dispatchSession(cmd: SessionCmd): { readonly redraw: boolean } {
  switch (cmd.k) {
    case 'select':
      // 选中且只改选中：这就是"两路信号分开"（R15）。列表与画布各自订阅自己的字段。
      timelineStore.set((prev) => (prev.selectedId === cmd.id ? prev : { ...prev, selectedId: cmd.id }));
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
