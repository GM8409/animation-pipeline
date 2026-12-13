// 组缩放会话：起手锁组中心与手柄位置 → 拖动按投影比重算预览 → 抬手交出一批编辑。
// 缩放公式全在 `paint-canvas-rotate.ts`，这里只保存会话状态。
import { useRef } from 'react';
import type { ScaleDrag } from '../canvas/paint-canvas-down.ts';
import type { CanvasProto } from '../canvas/paint-canvas-geom.ts';
import { scaleEditsOf, scaleFactorAt, scaledPreviewOf } from '../canvas/paint-canvas-scale.ts';
import type { ScaleEdit } from '../canvas/paint-canvas-scale.ts';

export interface PaintScaleSession {
  readonly dragRef: { current: ScaleDrag | null };
  readonly previewRef: { current: CanvasProto | null };
  move(point: { readonly x: number; readonly y: number }): boolean;
  finish(): readonly ScaleEdit[] | null;
}

export function usePaintScales(repaint: () => void): PaintScaleSession {
  const dragRef = useRef<ScaleDrag | null>(null);
  const previewRef = useRef<CanvasProto | null>(null);
  return {
    dragRef,
    previewRef,
    move: (point) => {
      const drag = dragRef.current;
      if (drag === null) return false;
      const k = scaleFactorAt(drag.center, drag.from, point);
      drag.factor = k;
      drag.changed = Math.abs(k - 1) > 0.001;
      previewRef.current = drag.changed ? scaledPreviewOf(drag.proto0, scaleEditsOf(drag.proto0, drag.ids, drag.center, k)) : null;
      repaint();
      return true;
    },
    finish: () => {
      const drag = dragRef.current;
      dragRef.current = null;
      previewRef.current = null;
      if (drag === null || !drag.changed) return null;
      return scaleEditsOf(drag.proto0, drag.ids, drag.center, drag.factor);
    },
  };
}

