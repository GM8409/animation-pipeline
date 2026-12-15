// 分栏滑条：右栏拖宽（col）、时间轴拖高（row）。
//
// 为什么独立成件：拖动只改一个数字（宽度 / 高度），不写盘、不进 store；
// 起拖时记下起点与当前值，move 里按 delta 换算，松手解绑——三段都在这一个文件里。
import { useRef } from 'react';

export interface SizeGripProps {
  /** col = 竖条（左右拖，改宽度）；row = 横条（上下拖，改高度）。 */
  readonly orientation: 'col' | 'row';
  /** 当前值（px）：起拖时取快照，拖动中不读 props 避免旧闭包。 */
  readonly size: number;
  readonly min: number;
  readonly max: number;
  readonly onResize: (next: number) => void;
  readonly testId?: string;
}

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

export function SizeGrip({ orientation, size, min, max, onResize, testId }: SizeGripProps) {
  const start = useRef({ x: 0, y: 0, size: 0 });
  return (
    <div
      data-testid={testId}
      onPointerDown={(event) => {
        event.preventDefault();
        start.current = { x: event.clientX, y: event.clientY, size };
        const move = (ev: PointerEvent): void => {
          const delta = orientation === 'col' ? start.current.x - ev.clientX : ev.clientY - start.current.y;
          onResize(clamp(start.current.size + delta, min, max));
        };
        const up = (): void => {
          removeEventListener('pointermove', move);
          removeEventListener('pointerup', up);
        };
        addEventListener('pointermove', move);
        addEventListener('pointerup', up);
      }}
      style={{
        position: 'absolute',
        zIndex: 6,
        cursor: orientation === 'col' ? 'ew-resize' : 'ns-resize',
        ...(orientation === 'col'
          ? { left: 0, top: 0, bottom: 0, width: 6 }
          : { left: 0, right: 0, top: 0, height: 8 }),
      }}
    />
  );
}
