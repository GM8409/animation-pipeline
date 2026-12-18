// 绘画台「加点」工具的命中分流：面内 / 边中点 / 边自由点。
//
// 从 `paint-geom.ts` 分出来只为把导出压回 8 个（size 硬线）；只被画布用。
import { hitEdge, hitFace } from '../canvas/paint-points.ts';
import type { PaintAddHit, PaintAddMode } from '../canvas/paint-points.ts';

interface AddHandles {
  readonly local: readonly (readonly [number, number])[] | null;
  readonly faces: readonly { readonly loop: readonly number[]; readonly holes?: readonly (readonly number[])[] }[] | null;
  readonly edges: readonly (readonly [number, number])[] | null;
  toLocal(point: { readonly x: number; readonly y: number }): { x: number; y: number };
}

/** `inside` 只认面内（洞外）；`mid/free` 只认边。没命中 = null。 */
export function addHitOf(
  handles: AddHandles,
  point: { readonly x: number; readonly y: number },
  tol: number,
  mode: PaintAddMode,
): PaintAddHit | null {
  if (handles.local === null) return null;
  // 面环 / 边都在原始点空间：世界指针先经 toLocal 退回（骨帧 + 自转反转），落点也写原始空间。
  const at = handles.toLocal(point);
  if (mode === 'inside') {
    const face = handles.faces === null ? -1 : hitFace(handles.local, handles.faces, at);
    if (face < 0) return null;
    return { kind: 'inside', point: [at.x, at.y] };
  }
  const hit = handles.edges === null ? null : hitEdge(handles.local, handles.edges, at, tol);
  if (hit === null) return null;
  if (mode === 'mid') {
    const a = handles.local[hit.a]!;
    const b = handles.local[hit.b]!;
    return { kind: 'edge', a: hit.a, b: hit.b, point: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
  }
  return { kind: 'edge', a: hit.a, b: hit.b, point: hit.point };
}
