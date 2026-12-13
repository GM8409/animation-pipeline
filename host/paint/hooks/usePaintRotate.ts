// 组旋转会话：起手快照 → 拖动按增量重算预览 → 抬手交出一批编辑。
// 画布只持有这个 hook 的 ref；旋转公式全在 `paint-canvas-rotate.ts`，这里不重复。
import { useRef } from 'react';
import type { RotateDrag } from '../canvas/paint-canvas-down.ts';
import type { CanvasProto } from '../canvas/paint-canvas-geom.ts';
import { angleAt } from '../canvas/paint-geom.ts';
import { rotateEditsOf, rotatedPreviewOf } from '../canvas/paint-canvas-rotate.ts';
import type { RotateEdit } from '../canvas/paint-canvas-rotate.ts';

export interface PaintRotateSession {
  readonly dragRef: { current: RotateDrag | null };
  readonly previewRef: { current: CanvasProto | null };
  /** 拖动中：更新预览；没起手返回 false。 */
  move(point: { readonly x: number; readonly y: number }): boolean;
  /** 抬手：清会话，返回要提交的编辑（没动 = null）。 */
  finish(): readonly RotateEdit[] | null;
}

export function usePaintRotate(repaint: () => void): PaintRotateSession {
  const dragRef = useRef<RotateDrag | null>(null);
  const previewRef = useRef<CanvasProto | null>(null);
  return {
    dragRef,
    previewRef,
    move: (point) => {
      const drag = dragRef.current;
      if (drag === null) return false;
      let da = angleAt(drag.center, point) - drag.a0;
      da = (((da + 180) % 360) + 360) % 360 - 180;
      drag.da = da;
      drag.changed = Math.abs(da) > 0.01;
      previewRef.current = rotatedPreviewOf(drag.proto0, rotateEditsOf(drag.proto0, drag.ids, drag.center, da));
      repaint();
      return true;
    },
    finish: () => {
      const drag = dragRef.current;
      dragRef.current = null;
      previewRef.current = null;
      if (drag === null || !drag.changed) return null;
      return rotateEditsOf(drag.proto0, drag.ids, drag.center, drag.da);
    },
  };
}
