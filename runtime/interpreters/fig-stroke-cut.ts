// 手绘橡皮的两档（M2-03）：整笔删除 / 按半径精细切开。
//
// 口径抄 draw 的 `paint.js`：`eraseAt` 先用 `strokeHit` 判整笔，再按 `fineCut` 的
// "线段 × 橡皮圆求交" 留圆外部分；断口宽度由半径决定，不修补端点。
// 坐标一律与传入的 `strokes` 同一套（调用方负责把指针换进来，见 `paint-brush-session`）。
import type { Stroke } from './fig-strokes.ts';

export type Pt = readonly [number, number];

/** 点到线段的距离（draw `geometry.js` 的同一条）。 */
function distToSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len < 1e-12 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len));
  const cx = ax + dx * t;
  const cy = ay + dy * t;
  return Math.hypot(px - cx, py - cy);
}

/** 整笔命中：笔迹任一段落在"橡皮半径 + 半线宽"内就算擦到（draw `strokeHit`）。
 *  `minHalf` 是 1.5 屏幕 px 换算到当前坐标系的长度（高分屏 / 放大编辑时不能按 1.5 个世界单位算，
 *  否则整笔橡皮的识别范围会在高倍缩放下大出一大圈）。 */
export function strokeNear(stroke: Stroke, point: Pt, radius: number, minHalf = 0): boolean {
  const tol = radius + Math.max(minHalf, stroke.width / 2);
  const pts = stroke.points;
  if (pts.length < 2) return false;
  for (let i = 1; i < pts.length; i += 1) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    if (distToSeg(point[0], point[1], a[0], a[1], b[0], b[1]) <= tol) return true;
  }
  return false;
}

/** 把一笔按橡皮圆切开：返回圆外的各段；一笔被整段吃掉时返回空数组，没碰到返回 null。
 *  切的是笔迹中心线，半径按 `橡皮半径 + 半线宽` 算：剩余两段的圆头会各伸回半线宽，
 *  所以画面上真正露出的缺口宽度仍等于橡皮直径（光标圈），同时粗笔迹的边缘也能擦到。 */
export function cutStroke(stroke: Stroke, point: Pt, radius: number): Stroke[] | null {
  const pts = stroke.points;
  if (pts.length < 2) return null;
  const [qx, qy] = point;
  const r = radius + stroke.width / 2;
  const r2 = r * r;
  const inside = (x: number, y: number): boolean => (x - qx) ** 2 + (y - qy) ** 2 <= r2;
  const runs: (readonly [number, number])[][] = [];
  let run: (readonly [number, number])[] = [];
  let hit = false;
  let prev = pts[0]!;
  if (inside(prev[0], prev[1])) hit = true;
  else run.push(prev);

  for (let i = 1; i < pts.length; i += 1) {
    const cur = pts[i]!;
    const dx = cur[0] - prev[0];
    const dy = cur[1] - prev[1];
    const fx = prev[0] - qx;
    const fy = prev[1] - qy;
    const A = dx * dx + dy * dy;
    const B = 2 * (fx * dx + fy * dy);
    const C = fx * fx + fy * fy - r2;
    const ts = [0, 1];
    if (A > 1e-12) {
      const disc = B * B - 4 * A * C;
      if (disc > 0) {
        const sq = Math.sqrt(disc);
        const r1 = (-B - sq) / (2 * A);
        const r2t = (-B + sq) / (2 * A);
        if (r1 > 0 && r1 < 1) ts.push(r1);
        if (r2t > 0 && r2t < 1) ts.push(r2t);
      }
    }
    ts.sort((a, b) => a - b);
    for (let k = 0; k + 1 < ts.length; k += 1) {
      const a = ts[k]!;
      const b = ts[k + 1]!;
      if (b - a < 1e-9) continue;
      const mid = (a + b) / 2;
      if (inside(prev[0] + dx * mid, prev[1] + dy * mid)) {
        hit = true;
        if (run.length >= 2) runs.push(run);
        run = [];
        continue;
      }
      const pa: readonly [number, number] = a > 0 ? [prev[0] + dx * a, prev[1] + dy * a] : prev;
      if (run.length === 0) run.push(pa);
      else if (a > 0) run.push(pa);
      run.push([prev[0] + dx * b, prev[1] + dy * b]);
    }
    prev = cur;
  }
  if (run.length >= 2) runs.push(run);
  if (!hit) return null;
  return runs.map((points) => ({
    ...stroke,
    points: points.map(([x, y]) => [x, y] as [number, number]),
  }));
}

/** 一次擦除：`fine` 走精细切口，否则整笔删；返回新笔迹表与"有没有擦到"。 */
export function eraseStrokes(
  strokes: readonly Stroke[],
  point: Pt,
  radius: number,
  fine: boolean,
  minHalf = 0,
): { readonly hit: boolean; readonly strokes: Stroke[] } {
  const out: Stroke[] = [];
  let hit = false;
  for (const stroke of strokes) {
    if (!fine) {
      if (strokeNear(stroke, point, radius, minHalf)) hit = true;
      else out.push(stroke);
      continue;
    }
    const parts = cutStroke(stroke, point, radius);
    if (parts === null) out.push(stroke);
    else {
      hit = true;
      out.push(...parts);
    }
  }
  return { hit, strokes: out };
}
