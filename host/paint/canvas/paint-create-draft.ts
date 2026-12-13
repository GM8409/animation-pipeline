// 创建几何的草稿状态与迁移：只有"拖框"和"逐点"两种草稿，迁移一律是纯函数。
//
// 会话本身（refs、键盘、finishKey）留在 `paint-canvas-create.ts`；这里只回答
// "按下一个点之后草稿长什么样"和"抬手时能不能落件"，方便单测也方便读。
import type { Prototype } from '../../../contract/schema/prototype.ts';
import { boneLocalPointOf } from './paint-geom.ts';
import { nearestSnap, snapPointsOf } from './paint-snap.ts';
import type { SnapPoint } from './paint-snap.ts';
import { partFromDrag, partFromPoints } from '../ops/paint-create.ts';
import type { CreateOptions, NewShapePart, PaintCreateTool } from '../ops/paint-create.ts';
import type { CreateSource } from '../ops/paint-pending.ts';

type FigProto = Extract<Prototype, { engine: 'fig' }>;

export interface Pt {
  x: number;
  y: number;
}

/** 拖框草稿；`moved` 记"这次按下真的拖动过"，没拖动就当点一下，不落件。 */
export interface RectDraft {
  a: Pt;
  b: Pt;
  moved: boolean;
}

/** 逐点草稿；`hover` 是预览的活头，`snap` 是吸到的候选（画指示圆用）。 */
export interface PolyDraft {
  points: Pt[];
  hover: Pt | null;
  snap: Pt | null;
}

/** 逐点一次点击要吃的东西；骨链与线 / 多边形只差"落哪个坐标空间 / 吸不吸"。 */
export interface StepArgs {
  readonly proto: FigProto;
  readonly bone: string | null;
  readonly tool: PaintCreateTool;
  readonly point: Pt;
  readonly pending: PolyDraft | null;
  readonly tol: number;
  /** 形似的开关在调用处算（`createOpts.snap !== false`），这里只吃布尔。 */
  readonly snapOn: boolean;
}

/** 拖框按下：起一个零尺寸的框。 */
export const rectDownOf = (point: Pt): RectDraft => ({ a: point, b: point, moved: false });

/** 拖框移动：超过 2px 才算真拖过（draw 同口径）。 */
export const rectMoveOf = (rect: RectDraft, point: Pt): RectDraft => ({
  ...rect,
  b: point,
  moved: rect.moved || Math.hypot(point.x - rect.a.x, point.y - rect.a.y) > 2,
});

/** 拖框抬手落件：没拖动、或当前不是拖框工具时返回 null。 */
export function rectPartOf(args: {
  readonly proto: FigProto;
  readonly bone: string | null;
  readonly tool: PaintCreateTool | null;
  readonly rect: RectDraft;
  readonly opts: CreateOptions;
}): { part: NewShapePart; source: CreateSource } | null {
  const { proto, bone, tool, rect, opts } = args;
  if (!rect.moved || (tool !== 'rect' && tool !== 'circle')) return null;
  const a = boneLocalPointOf(proto, bone, rect.a);
  const b = boneLocalPointOf(proto, bone, rect.b);
  const made = partFromDrag(tool, [a.x, a.y], [b.x, b.y], opts);
  if (made === null) return null;
  return { part: made, source: { tool, a: [a.x, a.y], b: [b.x, b.y] } };
}

/** 吸附候选：已有实例的显式点，再加本次首点（多边形点回首点即闭合）。 */
function snapHitOf(
  proto: FigProto,
  bone: string | null,
  point: SnapPoint,
  first: SnapPoint | null,
  tol: number,
): { point: SnapPoint; first: boolean } | null {
  const candidates = snapPointsOf(proto).map((hit) => boneLocalPointOf(proto, bone, hit));
  if (first !== null) candidates.push(first);
  const hit = nearestSnap(candidates, point, tol);
  if (hit === null) return null;
  return { point: hit, first: first !== null && hit === first };
}

/** 逐点按下追加一个点；点在首点吸附圈里时只报 `close`（够不够 3 点由会话判）。 */
export function appendPointOf(args: StepArgs): { draft: PolyDraft; close: boolean } {
  const { proto, bone, tool, point, pending, tol, snapOn } = args;
  // 新骨链是骨架级操作：点落**原型局部**，不跟当前选中的骨走。
  const space = tool === 'bone' ? null : bone;
  const local = boneLocalPointOf(proto, space, point);
  const first = pending?.points[0] ?? null;
  const hit = tool === 'poly' && snapOn ? snapHitOf(proto, space, local, first, tol) : null;
  if (hit !== null && hit.first) return { draft: pending ?? { points: [], hover: null, snap: null }, close: true };
  const q = hit?.point ?? local;
  const points = pending === null ? [q] : [...pending.points, q];
  return { draft: { points, hover: q, snap: hit?.point ?? null }, close: false };
}

/** 逐点移动：只换悬停活头与吸附指示，点集不动。 */
export function hoverOf(args: StepArgs): PolyDraft {
  const { proto, bone, tool, point, pending, tol, snapOn } = args;
  const space = tool === 'bone' ? null : bone;
  const local = boneLocalPointOf(proto, space, point);
  const hit = tool === 'poly' && snapOn
    ? snapHitOf(proto, space, local, pending?.points[0] ?? null, tol)
    : null;
  return { points: pending?.points ?? [], hover: hit?.point ?? local, snap: hit?.point ?? null };
}

/** 收尾一次逐点草稿：`bone` 交出折点，`line` / `poly` 交出一块新部件。 */
export type DraftCommit =
  | { readonly kind: 'bone'; readonly points: (readonly [number, number])[] }
  | { readonly kind: 'part'; readonly part: NewShapePart; readonly source: CreateSource };

/** 点不够 / 形状退化时返回 null，草稿原样留着——与"没按回车"同义。 */
export function commitDraftOf(
  tool: PaintCreateTool | null,
  pending: PolyDraft | null,
  opts: CreateOptions,
): DraftCommit | null {
  if (pending === null) return null;
  const points = pending.points.map(({ x, y }) => [x, y] as const);
  if (tool === 'bone') return points.length < 2 ? null : { kind: 'bone', points };
  if (tool !== 'line' && tool !== 'poly') return null;
  const made = partFromPoints(tool, points, opts);
  if (made === null) return null;
  return { kind: 'part', part: made, source: { tool, points } };
}
