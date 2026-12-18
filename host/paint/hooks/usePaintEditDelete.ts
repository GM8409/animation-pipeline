// 编辑态的 Delete 分派；单独成钩子只为把 `usePaintState` 压回 80 行。
import { useEffect } from 'react';
import type { PaintMode } from './paint-keys.ts';
import type { PaintEditSub } from '../canvas/paint-points.ts';
import { paintActions } from '../ops/paint-mutations.ts';

export function useEditDelete(
  sel: {
    readonly mode: PaintMode;
    readonly part: string | null;
    readonly point: number | null;
    readonly point2?: number | null;
    readonly points?: readonly number[];
    readonly edges: readonly (readonly [number, number])[];
    readonly faces: readonly number[];
    readonly editSub: PaintEditSub;
  },
  actions: ReturnType<typeof paintActions>,
  clear: (kind: PaintEditSub) => void,
): void {
  const { mode, part, point, point2 = null, points, edges, faces, editSub } = sel;
  useEffect(() => {
    if (mode !== 'edit' || part === null) return;
    const onKey = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null;
      if (target !== null && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (event.code !== 'Delete' && event.code !== 'Backspace') return;
      if (editSub === 'point' && point !== null) {
        const picked = points !== undefined && points.length > 0
          ? [...new Set(points)]
          : point2 !== null && point2 !== point ? [point, point2] : [point];
        if (picked.length > 1) void actions.onDeletePoints(part, picked);
        else actions.onDeletePoint(part, point);
      } else if (editSub === 'edge' && edges.length > 0) actions.onDeleteEdge(part, [...edges]);
      else if (editSub === 'face' && faces.length > 0) actions.onDeleteFace(part, faces);
      else return;
      event.preventDefault();
      clear(editSub);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [mode, part, point, point2, points, edges, faces, editSub, actions, clear]);
}
