// 编辑态空白左键框选（对齐 draw `boxSelect.js applyBoxSelect` 的点 / 边 / 面口径）：
//   点：点本身落在框内；
//   边：无向边两端点都在框内；
//   面：外环或任意洞环有一个顶点落在框内。
// 坐标用 `partHandlesOf` 给的世界点，与 `usePaintMarquee` 记的世界坐标同一套。
import type { CanvasProto } from './paint-canvas-geom.ts';
import type { PaintEditSub } from './paint-points.ts';
import { partHandlesOf } from './paint-geom.ts';

interface Point {
  readonly x: number;
  readonly y: number;
}

export interface EditMarqueeRect {
  readonly a: Point;
  readonly b: Point;
}

export interface EditMarqueeHit {
  readonly points: readonly number[];
  readonly edges: readonly (readonly [number, number])[];
  readonly faces: readonly number[];
}

const EMPTY: EditMarqueeHit = { points: [], edges: [], faces: [] };

export function editMarqueeHit(
  proto: CanvasProto,
  part: string | null,
  sub: PaintEditSub,
  rect: EditMarqueeRect,
): EditMarqueeHit {
  if (part === null) return EMPTY;
  const handles = partHandlesOf(proto, part);
  if (handles === null || handles.points === null) return EMPTY;
  const x0 = Math.min(rect.a.x, rect.b.x);
  const x1 = Math.max(rect.a.x, rect.b.x);
  const y0 = Math.min(rect.a.y, rect.b.y);
  const y1 = Math.max(rect.a.y, rect.b.y);
  const inside = (index: number): boolean => {
    const p = handles.points?.[index];
    return p !== undefined && p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1;
  };
  if (sub === 'edge') {
    const edges = (handles.edges ?? []).filter(([a, b]) => inside(a) && inside(b));
    return { points: [], edges, faces: [] };
  }
  if (sub === 'face') {
    const faces: number[] = [];
    (handles.faces ?? []).forEach((face, index) => {
      const ring = [...face.loop, ...(face.holes ?? []).flat()];
      if (ring.some(inside)) faces.push(index);
    });
    return { points: [], edges: [], faces };
  }
  const points: number[] = [];
  handles.points.forEach((_, index) => {
    if (inside(index)) points.push(index);
  });
  return { points, edges: [], faces: [] };
}