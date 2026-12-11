// B4b · 世界视图：世界铺满 + 视口框 + 四角手柄（摄像区唯一知道 canvas 的地方）
//
// 三层，各司其职：
//   · 世界层（下 canvas）：用 `overview` 当取景，走 runtime 的 `render` —— 与成片同一条绘制链；
//   · 蒙版层（上 canvas）：`maskRects` 四块压暗 + 视口框描边（在 `useWorldPaint` 里）；
//   · 手柄（DOM div）：要 pointer 事件、要好命中，画在 canvas 上等于自己再实现一遍命中。
//
// 拖动期间只 `onPreview`，松手才 `onCommit`：预览不进文档，写盘一次（与 B3c 的拖块同一条纪律）。
import { forwardRef, useImperativeHandle } from 'react';
import type { Box } from '../../contract/types.ts';
import type { Stage } from '../../runtime/render.ts';
import { layoutOf, toScreen } from '../../runtime/framing.ts';
import { useViewportDrag } from './useViewportDrag.ts';
import { useWorldPaint } from './useWorldPaint.ts';

export interface WorldViewHandle {
  /** 画一帧世界（播放用：不经 React，不写 store）。 */
  draw(t: number): void;
}

export interface WorldViewProps {
  readonly stage: Stage;
  readonly t: number;
  /** 视口（世界单位）。播放时随 t 动，暂停时 = 选中关键帧的矩形。 */
  readonly viewport: Box;
  /** 看世界用的取景（世界单位）。**只在 stage 变时改**，拖动时不重算。 */
  readonly overview: Box;
  /** 工程锁了宽高比时给 `framing.aspect`：拖角只等比（todo-5 验收 4）。 */
  readonly aspect?: number;
  readonly onPreview: (rect: Box | null) => void;
  readonly onCommit: (rect: Box) => void;
}

const HANDLES = [
  { id: 'nw', left: '0%', top: '0%', cursor: 'nwse-resize' },
  { id: 'ne', left: '100%', top: '0%', cursor: 'nesw-resize' },
  { id: 'sw', left: '0%', top: '100%', cursor: 'nesw-resize' },
  { id: 'se', left: '100%', top: '100%', cursor: 'nwse-resize' },
] as const;

export const WorldView = forwardRef<WorldViewHandle, WorldViewProps>(function WorldView(props, ref) {
  const { stage, t, viewport, overview, aspect, onPreview, onCommit } = props;
  const size = { w: stage.project.output.w, h: stage.project.output.h };
  const { worldRef, maskRef, draw } = useWorldPaint(stage, t, viewport, overview);

  useImperativeHandle(ref, () => ({ draw }), [draw]);

  const layout = layoutOf(overview, size);
  const screenBox = toScreen(viewport, overview, layout);
  const drag = useViewportDrag({ viewport, scale: layout.scale, canvasRef: worldRef, screenBox, aspect, onPreview, onCommit });

  return (
    <div
      className="world"
      data-testid="world"
      style={{ position: 'relative', width: '100%' }}
      onPointerDown={drag.onPointerDown}
      onPointerMove={drag.onPointerMove}
      onPointerUp={drag.onPointerUp}
    >
      <canvas
        ref={worldRef}
        width={size.w}
        height={size.h}
        style={{ width: '100%', height: 'auto', display: 'block', background: '#0b0b0f' }}
      />
      <canvas
        ref={maskRef}
        width={size.w}
        height={size.h}
        data-testid="cam-mask"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
      />
      <div
        data-testid="cam-frame"
        style={{
          position: 'absolute',
          left: `${(screenBox.x / size.w) * 100}%`,
          top: `${(screenBox.y / size.h) * 100}%`,
          width: `${(screenBox.w / size.w) * 100}%`,
          height: `${(screenBox.h / size.h) * 100}%`,
          cursor: 'move',
        }}
      >
        {HANDLES.map((handle) => (
          <div
            key={handle.id}
            data-handle={handle.id}
            style={{
              position: 'absolute',
              left: handle.left,
              top: handle.top,
              width: 12,
              height: 12,
              marginLeft: -6,
              marginTop: -6,
              background: '#59d0ff',
              border: '1px solid #0b0b0f',
              borderRadius: 2,
              cursor: handle.cursor,
            }}
          />
        ))}
      </div>
    </div>
  );
});
