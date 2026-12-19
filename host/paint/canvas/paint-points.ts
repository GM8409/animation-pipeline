// B8k · 绘画台编辑态的点命中（纯函数，画布只负责把指针换成素材坐标）
//
// 与 draw 的 `edit.js:vertexAt` 同一条判据：屏幕 8px 内取最近的点，不是"点进包围盒"。
// 拖点的数据改动在 `editPartOf({k:'points'})`；这里只回答"点到哪个点"和"挪完是什么样"。
/** 最近的点的下标；`tol` 是素材局部单位（画布传 8 / scale）。 */
export function hitPoint(
  points: readonly { readonly x: number; readonly y: number }[],
  point: { readonly x: number; readonly y: number },
  tol: number,
): number {
  let best = -1;
  let bestD = tol;
  for (let index = 0; index < points.length; index += 1) {
    const item = points[index]!;
    const d = Math.hypot(item.x - point.x, item.y - point.y);
    if (d <= bestD) {
      best = index;
      bestD = d;
    }
  }
  return best;
}

/** 只挪第 `index` 个点；其余点保持快照原值（draw 的 `dragVerts` 也是从 `pts0` 重算，不叠加误差）。 */
export function movedPoint(points: readonly (readonly [number, number])[], index: number, dx: number, dy: number): [number, number][] {
  return movedPoints(points, [index], dx, dy);
}

/** ⑪ 挪一组点（拖边两端 / 拖面整面顶点）：同样从 `pts0` 快照平移，不叠加误差。 */
export function movedPoints(points: readonly (readonly [number, number])[], indices: readonly number[], dx: number, dy: number): [number, number][] {
  const set = new Set(indices);
  return points.map(([x, y], i): [number, number] => (set.has(i) ? [x + dx, y + dy] : [x, y]));
}

/** 点到线段的最近点；退化线段（两端重合）返回端点。 */
function closestOnSeg(
  point: { readonly x: number; readonly y: number },
  a: readonly [number, number],
  b: readonly [number, number],
): [number, number] {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return [a[0], a[1]];
  const t = Math.max(0, Math.min(1, ((point.x - a[0]) * dx + (point.y - a[1]) * dy) / len2));
  return [a[0] + dx * t, a[1] + dy * t];
}

/** 编辑态的子态：点 / 边 / 面 / 骨架结构（draw 的编辑态是四选一的指针）。 */
export type PaintEditSub = 'point' | 'edge' | 'face' | 'bone';

/** 加点：面内孤立点 / 边中点 / 边自由点（draw 的 edgeAddMode 加 inside）。 */
export type PaintAddMode = 'inside' | 'mid' | 'free';

/** 一次"加点"命中的结果：落点已经换算到骨局部。 */
export type PaintAddHit =
  | { readonly kind: 'inside'; readonly point: [number, number] }
  | { readonly kind: 'edge'; readonly a: number; readonly b: number; readonly point: [number, number] };

export interface EdgeHit {
  readonly a: number;
  readonly b: number;
  /** 落点（骨局部）——自由加点时直接用它，中点模式取两端平均。 */
  readonly point: [number, number];
}
/** 最近的边；`tol` 是素材局部单位（画布传 8 / scale），都没有 = null。 */
export function hitEdge(
  points: readonly (readonly [number, number])[],
  edges: readonly (readonly [number, number])[],
  point: { readonly x: number; readonly y: number },
  tol: number,
): EdgeHit | null {
  let best: EdgeHit | null = null;
  let bestD = tol;
  for (const [a, b] of edges) {
    const pa = points[a];
    const pb = points[b];
    if (pa === undefined || pb === undefined) continue;
    const cp = closestOnSeg(point, pa, pb);
    const d = Math.hypot(cp[0] - point.x, cp[1] - point.y);
    if (d <= bestD) {
      bestD = d;
      best = { a, b, point: cp };
    }
  }
  return best;
}

/** 一个环的 even-odd 内测（射线法）；洞环再把结果翻一次。 */
function inRing(point: { readonly x: number; readonly y: number }, ring: readonly number[], points: readonly (readonly [number, number])[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const pi = points[ring[i]!];
    const pj = points[ring[j]!];
    if (pi === undefined || pj === undefined) continue;
    const crosses = (pi[1] > point.y) !== (pj[1] > point.y);
    if (crosses && point.x < ((pj[0] - pi[0]) * (point.y - pi[1])) / (pj[1] - pi[1]) + pi[0]) inside = !inside;
  }
  return inside;
}

/** 命中哪个面；洞用 even-odd 翻回来。没命中 = -1。 */
export function hitFace(
  points: readonly (readonly [number, number])[],
  faces: readonly { readonly loop: readonly number[]; readonly holes?: readonly (readonly number[])[] }[],
  point: { readonly x: number; readonly y: number },
): number {
  for (let i = 0; i < faces.length; i++) {
    const face = faces[i]!;
    let inside = inRing(point, face.loop, points);
    for (const hole of face.holes ?? []) if (inRing(point, hole, points)) inside = !inside;
    if (inside) return i;
  }
  return -1;
}
