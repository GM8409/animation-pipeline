// 绘画台的创建几何：把“拖框 / 逐点”收成一份点集 + 面或线，盒由点集现算。
//
// draw 的对应事实（`apps/paint/src/create.js` / `shapekit.js`）：
// - 矩形：拖框，四角一面；圆形：拖框，24 个顶点一圈，不自动圆滑；
// - 线：逐点点击不闭合，回车 / 双击结束；多边形：逐点点击，至少 3 点后闭合成一面。
// 这里只做基础形状；圆角 / 插值点 / 吸附是创建坞的选项，后一批再往这里接。
import type { Box } from '../../../contract/types.ts';
import type { ShapeTextureOf } from '../../../runtime/interpreters/fig-texture.ts';

export type PaintCreateTool = 'line' | 'rect' | 'circle' | 'poly' | 'bone';

/** 创建选项：与 draw `shapekit.js` 的 OPT 同口径，圆角是“创建期切角”，不是实例平滑。 */
export interface CreateOptions {
  readonly rectShape?: 'free' | 'square';
  readonly fillet?: number;
  readonly segs?: number;
  readonly verts?: number;
  /** 多边形逐点吸附（draw `shapekit.js` 的 `snap`，默认开）；线没有这项。 */
  readonly snap?: boolean;
  /** 闭合图形落件时从参考图按外轮廓抠出纹理（需要参考图已加载）；线 / 骨没有这项。 */
  readonly fromRef?: boolean;
}

export const CREATE_DEFAULTS: Record<PaintCreateTool, CreateOptions> = {
  line: { fillet: 0, segs: 4 },
  rect: { rectShape: 'free', fillet: 0, segs: 4 },
  circle: { verts: 24 },
  poly: { snap: true, fillet: 0, segs: 4 },
  bone: {},
};

export interface NewShapePart {
  readonly box: Box;
  readonly points?: readonly (readonly [number, number])[];
  readonly faces?: readonly { readonly loop: readonly number[] }[];
  readonly wires?: readonly (readonly [number, number])[];
  /** 形状名（不带序号）；序号在 `makeAddPart` 里按现有部件数补。 */
  readonly name?: string;
  readonly fill?: string | null;
  /** 描边色；`null` = 不描边。线默认给浅色，否则深色描边在深底画布上看不见。 */
  readonly stroke?: string | null;
  readonly tension?: number;
  /** 待定件在「完成」前也能转动 / 缩放：随 partAdd 原样落盘。 */
  readonly rot?: number;
  readonly pivot?: readonly [number, number];
  /** 参考图提取的静息纹理（创建完成后由宿主异步补上）；随 partAdd 一起落盘。 */
  readonly texture?: ShapeTextureOf;
}

export const CREATE_LABELS: Record<PaintCreateTool, string> = {
  line: '线',
  rect: '矩形',
  circle: '圆形',
  poly: '多边形',
  bone: '骨',
};

const dist = (a: readonly [number, number], b: readonly [number, number]): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** 去掉连续重复点；闭合环再顺手去掉与首点重合的末点。 */
function cleanPoints(input: readonly (readonly [number, number])[], closed: boolean): [number, number][] {
  const out: [number, number][] = [];
  for (const [x, y] of input) {
    const last = out[out.length - 1];
    if (last !== undefined && dist(last, [x, y]) < 1e-7) continue;
    out.push([x, y]);
  }
  if (closed && out.length > 2 && dist(out[0]!, out[out.length - 1]!) < 1e-7) out.pop();
  return out;
}

/**
 * 创建期圆角：每个角点沿两条邻边各内收 d，再用圆弧采样补点（draw `shapekit.js` 同算法）。
 * `pct` 0–50，`segs` 是每个角插入的点数；与实例态的 `tension` 无关。
 */
function filletPoints(
  input: readonly (readonly [number, number])[],
  closed: boolean,
  pct: number,
  segs: number,
): [number, number][] {
  const points = cleanPoints(input, closed);
  const n = points.length;
  const k = Math.min(Math.max(pct, 0) / 100, 0.5);
  if (k <= 0 || n < 3) return points;
  const segN = Math.min(Math.max(Math.round(segs), 0), 64);
  const out: [number, number][] = [];
  const first = closed ? 0 : 1;
  const last = closed ? n - 1 : n - 2;
  if (!closed) out.push([points[0]![0], points[0]![1]]);
  for (let i = first; i <= last; i += 1) {
    const prev = points[(i - 1 + n) % n]!;
    const cur = points[i]!;
    const next = points[(i + 1) % n]!;
    const l1 = dist(prev, cur);
    const l2 = dist(next, cur);
    if (l1 < 1e-9 || l2 < 1e-9) {
      out.push([cur[0], cur[1]]);
      continue;
    }
    const ux = (prev[0] - cur[0]) / l1;
    const uy = (prev[1] - cur[1]) / l1;
    const vx = (next[0] - cur[0]) / l2;
    const vy = (next[1] - cur[1]) / l2;
    const dot = ux * vx + uy * vy;
    if (dot < -0.999) {
      out.push([cur[0], cur[1]]);
      continue;
    }
    const half = Math.acos(Math.min(Math.max(dot, -1), 1)) / 2;
    const d = k * Math.min(l1, l2);
    const p1: [number, number] = [cur[0] + ux * d, cur[1] + uy * d];
    const p2: [number, number] = [cur[0] + vx * d, cur[1] + vy * d];
    let bx = ux + vx;
    let by = uy + vy;
    const bl = Math.hypot(bx, by);
    if (half < 1e-4 || bl < 1e-9 || Math.cos(half) < 1e-6) {
      out.push([cur[0], cur[1]]);
      continue;
    }
    bx /= bl;
    by /= bl;
    const ox = cur[0] + bx * (d / Math.cos(half));
    const oy = cur[1] + by * (d / Math.cos(half));
    const r = d * Math.tan(half);
    const a1 = Math.atan2(p1[1] - oy, p1[0] - ox);
    const a2 = Math.atan2(p2[1] - oy, p2[0] - ox);
    let sweep = a2 - a1;
    while (sweep > Math.PI) sweep -= Math.PI * 2;
    while (sweep < -Math.PI) sweep += Math.PI * 2;
    out.push(p1);
    for (let s = 1; s <= segN; s += 1) {
      const aa = a1 + (sweep * s) / (segN + 1);
      out.push([ox + Math.cos(aa) * r, oy + Math.sin(aa) * r]);
    }
    out.push(p2);
  }
  if (!closed) out.push([points[n - 1]![0], points[n - 1]![1]]);
  return cleanPoints(out, closed);
}

/** 拖框类（矩形 / 圆形）的盒；宽高为 0 的退化拖拽返回 null。 */
export function dragBoxOf(a: readonly [number, number], b: readonly [number, number]): Box | null {
  const x = Math.min(a[0], b[0]);
  const y = Math.min(a[1], b[1]);
  const w = Math.abs(b[0] - a[0]);
  const h = Math.abs(b[1] - a[1]);
  if (!(w > 0.004) || !(h > 0.004)) return null;
  return { x, y, w, h };
}

/** 点集的派生盒；线 / 多边形可能出现零宽或零高，和 draw 的退化拖拽一样不收。 */
export function boxOfPoints(points: readonly (readonly [number, number])[]): Box | null {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  const w = Math.max(...xs) - x;
  const h = Math.max(...ys) - y;
  if (!(w > 0.000001) || !(h > 0.000001)) return null;
  return { x, y, w, h };
}

/** 拖框的终点约束（矩形选「正方形」时取长边成方）；预览与落件共用同一份算式。 */
export function dragEndOf(
  tool: 'rect' | 'circle',
  a: readonly [number, number],
  b: readonly [number, number],
  opts: CreateOptions = {},
): readonly [number, number] {
  if (tool !== 'rect' || opts.rectShape !== 'square') return b;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const side = Math.max(Math.abs(dx), Math.abs(dy));
  return [a[0] + Math.sign(dx || 1) * side, a[1] + Math.sign(dy || 1) * side];
}

/** 矩形 / 圆形的拖框结果；圆形按选项的顶点数落一圈，矩形按选项倒角。 */
export function partFromDrag(
  tool: 'rect' | 'circle',
  a: readonly [number, number],
  b: readonly [number, number],
  opts: CreateOptions = {},
): NewShapePart | null {
  const end = dragEndOf(tool, a, b, opts);
  const box = dragBoxOf(a, end);
  if (box === null) return null;
  if (tool === 'rect') {
    const base: [number, number][] = [
      [box.x, box.y],
      [box.x + box.w, box.y],
      [box.x + box.w, box.y + box.h],
      [box.x, box.y + box.h],
    ];
    const points = filletPoints(base, true, opts.fillet ?? 0, opts.segs ?? 4);
    const derived = boxOfPoints(points);
    if (derived === null) return null;
    return { box: derived, points, faces: [{ loop: points.map((_, i) => i) }], name: '矩形', fill: '#e8e8ef', stroke: '#1c2431' };
  }
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const count = Math.min(Math.max(Math.round(opts.verts ?? 24), 3), 512);
  const points: [number, number][] = [];
  for (let i = 0; i < count; i += 1) {
    const t = (i / count) * Math.PI * 2 - Math.PI / 2;
    points.push([cx + Math.cos(t) * (box.w / 2), cy + Math.sin(t) * (box.h / 2)]);
  }
  const derived = boxOfPoints(points);
  if (derived === null) return null;
  return { box: derived, points, faces: [{ loop: points.map((_, i) => i) }], name: '圆形', fill: '#e8e8ef', stroke: '#1c2431' };
}

/** 逐点类（线 / 多边形）；线少于 2 点、多边形少于 3 点返回 null。 */
export function partFromPoints(
  tool: 'line' | 'poly',
  input: readonly (readonly [number, number])[],
  opts: CreateOptions = {},
): NewShapePart | null {
  let points = cleanPoints(input, tool === 'poly');
  if (tool === 'line' && points.length < 2) return null;
  if (tool === 'poly' && points.length < 3) return null;
  if (tool === 'line' && points.length === 2) {
    const [a, b] = points as [[number, number], [number, number]];
    points = [a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], b];
  }
  if ((opts.fillet ?? 0) > 0) points = filletPoints(points, tool === 'poly', opts.fillet ?? 0, opts.segs ?? 4);
  // 水平 / 垂直线的包围盒会有一边为 0，BoxSchema 不收；给末点 0.01 的厚度，
  // 与 draw 的退化线视觉上一致，同时让 box 仍是点集的真实包围盒。
  if (boxOfPoints(points) === null) {
    const last = points[points.length - 1]!;
    points[points.length - 1] = [last[0] + 0.01, last[1] + 0.01];
  }
  const box = boxOfPoints(points);
  if (box === null) return null;
  if (tool === 'line') {
    const wires = points.slice(1).map((_, i) => [i, i + 1] as const);
    return { box, points, wires, name: '线', fill: null, stroke: '#cfd9e8' };
  }
  return { box, points, faces: [{ loop: points.map((_, i) => i) }], name: '多边形', fill: '#e8e8ef', stroke: '#1c2431' };
}
