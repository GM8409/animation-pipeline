// 画布表面：只挂指针 / 双击 / 右键事件，绘制与状态都在 `PaintCanvas`。
import type { MouseEvent, PointerEvent, RefObject } from 'react';

export function PaintCanvasSurface({
  canvasRef,
  cursor,
  onDown,
  onMove,
  onUp,
  onLeave,
  onDoubleClick,
  onContextMenu,
}: {
  readonly canvasRef: RefObject<HTMLCanvasElement | null>;
  readonly cursor: string;
  readonly onDown: (event: PointerEvent<HTMLCanvasElement>) => void;
  readonly onMove: (event: PointerEvent<HTMLCanvasElement>) => void;
  readonly onUp: () => void;
  readonly onLeave: () => void;
  readonly onDoubleClick: (event: MouseEvent<HTMLCanvasElement>) => void;
  readonly onContextMenu: (event: MouseEvent<HTMLCanvasElement>) => void;
}) {
  return (
    <canvas
      ref={canvasRef}
      data-testid="paint-canvas"
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onPointerLeave={onLeave}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
      style={{ width: '100%', height: '100%', display: 'block', cursor, touchAction: 'none' }}
    />
  );
}
