// 骨树拖动会话：起手锁住原型与子树 → 拖动算一次相似变换的预览 → 抬手交一个 `RigSim`。
// 变换公式全在 `runtime/interpreters/fig-rig.ts`，这里只有会话状态。
import { useRef } from 'react';
import type { CanvasProto } from '../canvas/paint-canvas-geom.ts';
import type { Obb, RotatePoint } from '../canvas/paint-canvas-rotate.ts';
import { obbScaleHandlesOf, scaleFactorAt } from '../canvas/paint-canvas-scale.ts';
import { rigPreviewOf } from '../canvas/paint-rig.ts';
import type { RigSim } from '../../../runtime/interpreters/fig-rig.ts';

export type RigMode = 'move' | 'scale' | 'rotate';

export interface RigDrag {
  readonly proto0: CanvasProto;
  readonly scope: readonly string[];
  readonly mode: RigMode;
  readonly q0: RotatePoint;
  readonly center: RotatePoint;
  readonly from: RotatePoint | null;
  readonly a0: number;
  sim: RigSim;
  changed: boolean;
}

export interface PaintRigSession {
  readonly dragRef: { current: RigDrag | null };
  readonly previewRef: { current: CanvasProto | null };
  start(proto: CanvasProto, scope: readonly string[], mode: RigMode, point: RotatePoint, obb: Obb | null, handle: number): void;
  move(point: RotatePoint): boolean;
  finish(): { readonly scope: readonly string[]; readonly sim: RigSim } | null;
}

const NO_SIM: RigSim = { origin: [0, 0], dx: 0, dy: 0, scale: 1, angle: 0 };

export function usePaintRig(repaint: () => void): PaintRigSession {
  const dragRef = useRef<RigDrag | null>(null);
  const previewRef = useRef<CanvasProto | null>(null);
  return {
    dragRef,
    previewRef,
    start: (proto, scope, mode, point, obb, handle) => {
      const center = obb === null ? { x: 0, y: 0 } : { x: obb.cx, y: obb.cy };
      dragRef.current = {
        proto0: proto,
        scope,
        mode,
        q0: point,
        center,
        from: obb !== null && handle >= 0 ? (obbScaleHandlesOf(obb)[handle] ?? null) : null,
        a0: Math.atan2(point.y - center.y, point.x - center.x),
        sim: NO_SIM,
        changed: false,
      };
    },
    move: (point) => {
      const drag = dragRef.current;
      if (drag === null) return false;
      if (drag.mode === 'move') {
        const dx = point.x - drag.q0.x;
        const dy = point.y - drag.q0.y;
        drag.sim = { ...NO_SIM, dx, dy };
        drag.changed = Math.hypot(dx, dy) > 0.004;
      } else if (drag.mode === 'scale') {
        const k = drag.from === null ? 1 : scaleFactorAt(drag.center, drag.from, point);
        drag.sim = { ...NO_SIM, origin: [drag.center.x, drag.center.y], scale: k };
        drag.changed = Math.abs(k - 1) > 0.001;
      } else {
        const a1 = Math.atan2(point.y - drag.center.y, point.x - drag.center.x);
        const da = Math.atan2(Math.sin(a1 - drag.a0), Math.cos(a1 - drag.a0));
        drag.sim = { ...NO_SIM, origin: [drag.center.x, drag.center.y], angle: (da * 180) / Math.PI };
        drag.changed = Math.abs(da) > 0.0017;
      }
      previewRef.current = drag.changed ? rigPreviewOf(drag.proto0, drag.scope, drag.sim) : null;
      repaint();
      return true;
    },
    finish: () => {
      const drag = dragRef.current;
      dragRef.current = null;
      previewRef.current = null;
      if (drag === null || !drag.changed) return null;
      return { scope: drag.scope, sim: drag.sim };
    },
  };
}
