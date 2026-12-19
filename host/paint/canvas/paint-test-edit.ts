// 编辑态实测钩子的快照构建：把 `drawEditOverlay` 这一帧真交给绘制函数的点 / 边 / 面
// 转成测试可读的视图，供 Playwright 按素材局部坐标（附屏幕像素）点画布。
//
// 为什么单独成件：scene 文件守层数，快照的纯计算（选中判据、世界→屏幕换算）放这里，
// 渲染分支照旧只负责画。这里不读页面状态、不改几何，只做一份只读投影。
import type { Viewport } from '../../viewport.ts';
import type { PaintEditSub } from './paint-points.ts';

export interface PaintEditPointView {
  readonly index: number;
  /** 素材局部世界坐标（`partHandlesOf` 给的那份，含骨帧 / unit）。 */
  readonly x: number;
  readonly y: number;
  /** 屏幕坐标：sx = x * cam.scale + cam.ox（画布 CSS px，以 canvas 元素左上角为原点）。 */
  readonly sx: number;
  readonly sy: number;
  readonly selected: boolean;
}

export interface PaintEditEdgeView {
  readonly a: number;
  readonly b: number;
  readonly selected: boolean;
}

export interface PaintEditFaceView {
  readonly index: number;
  readonly loop: readonly number[];
  readonly holes: readonly (readonly number[])[];
  readonly selected: boolean;
}

export interface PaintEditView {
  readonly part: string | null;
  readonly editSub: string;
  /** 这一帧编辑叠加层是否真的画出了点（选中件在、handles 非空、points 非空）。 */
  readonly shown: boolean;
  readonly points: readonly PaintEditPointView[];
  readonly edges: readonly PaintEditEdgeView[];
  readonly faces: readonly PaintEditFaceView[];
}

/** 这一帧实际画出的引力场半径圈（画布 CSS px）；没开 / 没光标 = null。 */
export interface PaintFieldView {
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

/** `partHandlesOf` 的只读结构面（不引 PartHandles 本体，纯投影）。 */
export interface EditHandlesView {
  readonly points: readonly { readonly x: number; readonly y: number }[] | null;
  readonly edges: readonly (readonly [number, number])[] | null;
  readonly faces: readonly { readonly loop: readonly number[]; readonly holes?: readonly (readonly number[])[] }[] | null;
}

/** 快照要的选中状态来源（与 `drawEditOverlay` 读的是同一批 options）。 */
export interface EditViewSource {
  readonly part: string | null;
  readonly editSub: PaintEditSub;
  readonly point: number | null;
  readonly point2: number | null;
  readonly points?: readonly number[];
  readonly edges: readonly (readonly [number, number])[] | null;
  readonly faces: readonly number[];
}

/**
 * 编辑态但没画出点（part 为 null / handles 为 null / points 为 null / 空数组）的空快照：
 * part / editSub 照报，其余全空。每帧都给一次，不留上一帧的旧值。
 */
export function emptyEditView(part: string | null, editSub: string): PaintEditView {
  return { part, editSub, shown: false, points: [], edges: [], faces: [] };
}

/**
 * 这一帧真画出去的点 / 边 / 面投影。selected 判据与 `drawEditOverlay` 的高亮同源：
 *   点 = editSub === 'point' 且 index 命中 point / point2；
 *   边 = editSub === 'edge' 且该无向边在 options.edges 中（双向都算）；
 *   面 = editSub === 'face' 且 index 在 options.faces 中。
 */
export function editViewOf(handles: EditHandlesView, source: EditViewSource, cam: Viewport): PaintEditView {
  const raw = handles.points ?? [];
  const points = raw.map((point, index) => ({ point, index }));
  const edgeSet = new Set<string>();
  if (source.editSub === 'edge' && source.edges !== null) {
    for (const [a, b] of source.edges) {
      edgeSet.add(`${a},${b}`);
      edgeSet.add(`${b},${a}`);
    }
  }
  const faceSet = source.editSub === 'face' ? new Set(source.faces) : new Set<number>();
  return {
    part: source.part,
    editSub: source.editSub,
    shown: points.length > 0,
    points: points.map(({ point, index }) => ({
      index,
      x: point.x,
      y: point.y,
      sx: point.x * cam.scale + cam.ox,
      sy: point.y * cam.scale + cam.oy,
      selected: source.editSub === 'point' && (source.points !== undefined ? source.points.includes(index) : (index === source.point || index === source.point2)),
    })),
    edges: (handles.edges ?? []).map(([a, b]) => ({
      a,
      b,
      selected: source.editSub === 'edge' && edgeSet.has(`${a},${b}`),
    })),
    faces: (handles.faces ?? []).map((face, index) => ({
      index,
      loop: face.loop,
      holes: face.holes ?? [],
      selected: source.editSub === 'face' && faceSet.has(index),
    })),
  };
}
