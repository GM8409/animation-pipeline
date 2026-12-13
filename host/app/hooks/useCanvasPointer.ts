// 指针接线：`createPointer` 的三个 handler 每次渲染都会变，所以存进 ref，
// 监听只在挂孤岛时绑一次（`useCanvasIsland`），从 ref 里读最新的那个。
import { createPointer } from '../canvas/pointer.ts';
import type { PointerDeps, PointerHandlers } from '../canvas/pointer.ts';

export interface PointerWire extends PointerDeps {
  readonly down: { current: (event: PointerEvent) => void };
  readonly move: { current: (event: PointerEvent) => void };
  readonly up: { current: (event: PointerEvent) => void };
}

export function useCanvasPointer(wire: PointerWire): PointerHandlers {
  const pointer = createPointer(wire);
  wire.down.current = pointer.down;
  wire.move.current = pointer.move;
  wire.up.current = pointer.up;
  return pointer;
}
