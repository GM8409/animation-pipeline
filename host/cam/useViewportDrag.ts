// B4b · 视口拖拽：pointerdown 决定拖框还是拖角，pointermove 只预览，pointerup 才提交
//
// 坐标三套（画布像素 / CSS 像素 / 世界单位），换算只在这里做一次：
//   `css` = canvas.width / rect.width（画布像素比 CSS 像素）
//   `scale` = layout.scale（世界 → 画布像素）
// 谁再除一次 `scale`，拖起来就会"越拖越慢"。
import { useRef } from 'react';
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react';
import type { Box } from '../../contract/types.ts';
import { handleAt, moveRect, resizeRect, worldDelta } from './world.ts';
import type { Handle } from './world.ts';

interface Drag {
  readonly handle: Handle;
  readonly start: { x: number; y: number };
  readonly rect: Box;
  next: Box | null;
}

export interface DragOptions {
  readonly viewport: Box;
  readonly scale: number;
  readonly canvasRef: RefObject<HTMLCanvasElement | null>;
  readonly screenBox: Box;
  /** 工程锁了宽高比时给 `framing.aspect`，否则不给（自由缩放）。 */
  readonly aspect?: number;
  readonly onPreview: (rect: Box | null) => void;
  readonly onCommit: (rect: Box) => void;
}

export interface DragHandlers {
  readonly onPointerDown: (event: ReactPointerEvent) => void;
  readonly onPointerMove: (event: ReactPointerEvent) => void;
  readonly onPointerUp: (event: ReactPointerEvent) => void;
}

export function useViewportDrag(options: DragOptions): DragHandlers {
  const dragRef = useRef<Drag | null>(null);
  const { viewport, scale, canvasRef, screenBox, aspect, onPreview, onCommit } = options;

  const toCanvas = (event: ReactPointerEvent): { x: number; y: number; css: number } => {
    const canvas = canvasRef.current;
    if (canvas === null) return { x: 0, y: 0, css: 1 };
    const rect = canvas.getBoundingClientRect();
    const css = rect.width === 0 ? 1 : canvas.width / rect.width;
    return { x: (event.clientX - rect.left) * css, y: (event.clientY - rect.top) * css, css };
  };

  return {
    onPointerDown(event) {
      const point = toCanvas(event);
      const handle = handleAt(point, screenBox, 12 * point.css);
      if (handle === null) return;
      dragRef.current = { handle, start: point, rect: viewport, next: null };
      // happy-dom 没有 pointer capture：可选调用，真浏览器里照旧生效。
      event.currentTarget.setPointerCapture?.(event.pointerId);
    },
    onPointerMove(event) {
      const drag = dragRef.current;
      if (drag === null) return;
      const point = toCanvas(event);
      const dx = worldDelta(point.x - drag.start.x, scale);
      const dy = worldDelta(point.y - drag.start.y, scale);
      const next = drag.handle === 'move' ? moveRect(drag.rect, dx, dy) : resizeRect(drag.rect, drag.handle, dx, dy, { aspect });
      drag.next = next;
      onPreview(next);
    },
    onPointerUp() {
      const drag = dragRef.current;
      dragRef.current = null;
      if (drag === null) return;
      if (drag.next !== null) onCommit(drag.next);
      onPreview(null);
    },
  };
}
