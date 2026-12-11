// B6b · 拖动：像素只在浮层，松手才落一条命令
//
// 三条纪律（arch-4 G12 新口径 / todo-7 风险 2）：
//   1. **拖动过程不写文件**：`pointermove` 只改浮层偏移，`pointerup` 才发一次命令；
//   2. **一次拖动 = 一次 `/op`**：撤销按"几次拖动"算，不是按"几帧 mouse move"算；
//   3. **像素不外流**：进 `patchInstance` 之前必须换成世界单位，否则换个窗口大小，
//      同一份拖动就写出不同坐标。
//
// 这里全是纯函数：不读 store、不碰 DOM、不发请求。指针与写盘留给 `CanvasArea`。
import type { Box } from '../../../contract/types.ts';
import type { Stage } from '../../../runtime/render.ts';
import { screenBoxOf } from '../../../runtime/render.ts';
import round4 from '../../../runtime/round.ts';
import type { Pt } from './interact.ts';

/** 起拖后位移小于这个像素数，算"原地按一下"，不是拖动（与选中同义）。 */
export const DRAG_MIN_PX = 2;

export interface DragState {
  readonly kind: 'move';
  /** 参与拖动的实例：起拖时的那份选中快照，拖动中选中变了也不改。 */
  readonly ids: readonly string[];
  readonly from: Pt;
  readonly to: Pt;
}

/** 世界位移增量。与 `patch.shiftInstances` 的入参同形。 */
export interface MoveDelta {
  readonly dx: number;
  readonly dy: number;
}

export function dragStart(ids: readonly string[], at: Pt): DragState {
  return { kind: 'move', ids: [...ids], from: at, to: at };
}

export function dragTo(state: DragState, at: Pt): DragState {
  return { ...state, to: at };
}

/** 画布像素位移（浮层用它，正值向右下）。 */
export function dragPx(state: DragState): Pt {
  return { x: state.to.x - state.from.x, y: state.to.y - state.from.y };
}

export function isDrag(state: DragState): boolean {
  const { x, y } = dragPx(state);
  return Math.abs(x) >= DRAG_MIN_PX || Math.abs(y) >= DRAG_MIN_PX;
}

const ORIGIN: Box = { x: 0, y: 0, w: 0, h: 0 };

/**
 * 像素位移 → 世界位移（**增量**：`dx/dy`，不是点）。
 *
 * 名字是 `dx/dy` 而不是 `x/y`：这个值会直接进 `patch.shiftInstances`，
 * 一旦形状写成 `{x,y}`，那边读到 `undefined`，写出来的就是 `"x": null`——
 * 探针第一版就这么把副本写坏过一次（width/height 都在，值是 null）。
 *
 * 不自己算 `camRect / output`：视差实例（`depth < 1`）的取景与全景不同，
 * 这里统一走 `screenBoxOf` 这把尺子——画面与命中用的是同一个数，反解才不会差半个像素。
 */
export function worldDeltaOf(stage: Stage, t: number, px: Pt, depth = 1): MoveDelta {
  const zero = screenBoxOf(stage, t, ORIGIN, undefined, depth);
  const oneX = screenBoxOf(stage, t, { ...ORIGIN, x: 1 }, undefined, depth);
  const oneY = screenBoxOf(stage, t, { ...ORIGIN, y: 1 }, undefined, depth);
  const perX = oneX.x - zero.x;
  const perY = oneY.y - zero.y;
  if (perX === 0 || perY === 0) {
    // 取景退化（cam 宽或高为 0）时不该拖：宁可报 0，也不写出 NaN 或 Infinity。
    return { dx: 0, dy: 0 };
  }
  return { dx: round4(px.x / perX), dy: round4(px.y / perY) };
}
