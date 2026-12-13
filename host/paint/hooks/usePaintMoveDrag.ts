// 对象态拖动（一块 / 整组）的会话状态：按下记原盒，移动只改 dx / dy，抬手一次交给写盘。
//
// 单独成文件只为压 `PaintCanvas.tsx` 的 400 行硬线；不持有别的语义。
import { useRef } from 'react';
import type { Box } from '../../../contract/types.ts';
import type { MoveDrag } from '../canvas/paint-canvas-down.ts';
import { movedBoxes } from '../canvas/paint-canvas-move.ts';

export interface PaintMoveDragHandle {
  readonly moveRef: { readonly current: MoveDrag | null };
  /** 抬手：有位移才把每块新盒交给 `onBoxes`；返回是否处理了这次拖动。 */
  readonly finish: (onBoxes: (boxes: readonly { readonly id: string; readonly box: Box }[]) => void) => boolean;
  /** 拖动中：按起手点算 dx / dy，返回是否正在拖。 */
  readonly move: (point: { readonly x: number; readonly y: number }, camScale: number) => boolean;
}

export function usePaintMoveDrag(repaint: () => void): PaintMoveDragHandle {
  const moveRef = useRef<MoveDrag | null>(null);
  const move = (point: { readonly x: number; readonly y: number }, camScale: number): boolean => {
    const drop = moveRef.current;
    if (drop === null) return false;
    const dx = point.x - drop.start.x;
    const dy = point.y - drop.start.y;
    const toll = 0.5 / camScale;
    moveRef.current = { ...drop, dx, dy, changed: drop.changed || Math.abs(dx) > toll || Math.abs(dy) > toll };
    repaint();
    return true;
  };
  const finish = (onBoxes: (boxes: readonly { readonly id: string; readonly box: Box }[]) => void): boolean => {
    const drop = moveRef.current;
    if (drop === null) return false;
    moveRef.current = null;
    if (drop.changed) onBoxes(movedBoxes(drop));
    repaint();
    return true;
  };
  return { moveRef, finish, move };
}
