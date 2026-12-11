// B4b · 摄像区命令表（arch-4 G6：封闭、可枚举，不在表里的就是"不存在"）
//
// 两类分开：**会话命令**只改 `camStore`（seek / play / pause / 选中关键帧 / 拖动预览），
// **工程命令**（改矩形、加、删关键帧）走 `useEditCam` → `postDoc`，这里只立类型。
// 摄像区**不提供** `drag.instance`：实例在这一区只被看（G2），拖框不能顺带把实例拖走。
import type { Box } from '../../contract/types.ts';
import { camStore } from './state.ts';

export type CamSessionCmd =
  | { readonly k: 'seek'; readonly t: number }
  | { readonly k: 'play' }
  | { readonly k: 'pause' }
  | { readonly k: 'key'; readonly at: number }
  | { readonly k: 'drag'; readonly rect: Box | null };

/**
 * 工程命令的形状。真的写盘在 `hooks/useEditCam.ts`——组件只派发这个描述，
 * 落盘失败由 hook 写 `status`，组件不自己 fetch（与 B3c 同一条纪律）。
 */
export type CamEdit =
  | { readonly kind: 'rect'; readonly at: number; readonly rect: Box }
  | { readonly kind: 'add'; readonly at: number; readonly rect: Box }
  | { readonly kind: 'del'; readonly at: number };

/** 会话命令的唯一入口。返回"要不要重画"。 */
export function dispatchCam(cmd: CamSessionCmd): { readonly redraw: boolean } {
  switch (cmd.k) {
    case 'seek':
      camStore.set((prev) => (prev.t === cmd.t ? prev : { ...prev, t: cmd.t }));
      return { redraw: true };
    case 'play':
      camStore.set((prev) => (prev.playing ? prev : { ...prev, playing: true }));
      return { redraw: false };
    case 'pause':
      camStore.set((prev) => (prev.playing ? { ...prev, playing: false } : prev));
      return { redraw: false };
    case 'key':
      camStore.set((prev) => (prev.keyAt === cmd.at ? prev : { ...prev, keyAt: cmd.at }));
      return { redraw: false };
    case 'drag':
      camStore.set((prev) => (prev.drag === cmd.rect ? prev : { ...prev, drag: cmd.rect }));
      return { redraw: true };
  }
}
