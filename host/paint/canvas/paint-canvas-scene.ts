// 画布这一帧：底色 / 实例 / 骨 / 编辑叠加 / 对象选择 / 超级选择预览。
//
// 从 `PaintCanvas` 的 effect 里搬出来，只为让画布文件守 400 行；这里不持有状态，
// 只按传入的 proto、视图与 hot 画一次，并把命中要用的骨段与部件盒交回调用方。
import type { Part } from '../../../contract/fig-types.ts';
import type { Viewport } from '../../viewport.ts';
import type { Box } from '../../../contract/types.ts';
import type { CanvasProto } from './paint-canvas-geom.ts';
import type { BoneNode, Stick } from '../../../runtime/bones.ts';
import { boneSticksOf } from '../../../runtime/bones.ts';
import { world } from '../../../contract/types.ts';
import { drawFig, figPartBoxes } from '../../../runtime/interpreters/fig.ts';
import { expandGroupIdsOf } from '../../../runtime/interpreters/layer-groups.ts';
import { contextRaster } from '../../components/canvas/raster2d.ts';
import { drawBackdrop } from './backdrop.ts';
import { drawCalLines, drawRefImage } from './paint-canvas-ref.ts';
import type { PaintRefView } from './paint-ref-types.ts';
import { drawEdgesOutline, drawFacePick, drawPoints } from './paint-overlay.ts';
import { drawMarquee, drawObjectSelection } from './paint-overlay-sel.ts';
import { drawSuperPickBone, drawSuperPickBox, drawSuperPickCrosshair, drawSuperPickLabel } from './paint-overlay-pick.ts';
import { drawBindLinks } from './paint-overlay-bind.ts';
import { fieldRadiusPx } from './paint-canvas-field.ts';
import { drawBonesMode } from './paint-canvas-draw.ts';
import { hiddenPart, lockedPart } from './paint-canvas-down.ts';
import { partHandlesOf } from './paint-geom.ts';
import { groupObbOf } from './paint-canvas-rotate.ts';
import type { PaintAddMode, PaintEditSub } from './paint-points.ts';
import type { PaintWeightHandle } from '../hooks/usePaintWeight.ts';
import type { PaintCreateTool } from '../ops/paint-create.ts';
import type { SuperHot } from './paint-super-pick.ts';

export interface PaintSceneOptions {
  readonly ctx: CanvasRenderingContext2D;
  readonly view: CanvasProto;
  /** 手绘预览块（M2-01）：只画不命中，量盒也不认它。 */
  readonly previewPart?: Part | null;
  readonly pose: Readonly<Record<string, number>>;
  readonly width: number;
  readonly height: number;
  readonly cam: Viewport;
  readonly showGrid: boolean;
  readonly showAxes: boolean;
  readonly showBones: boolean;
  readonly objectMode: boolean;
  readonly edit: boolean;
  readonly editSub: PaintEditSub;
  readonly createTool: PaintCreateTool | null;
  readonly part: string | null;
  readonly parts: readonly string[];
  readonly point: number | null;
  readonly point2: number | null;
  readonly edges: readonly (readonly [number, number])[] | null;
  readonly faces: readonly number[];
  readonly bone: string | null;
  readonly selBones: readonly string[];
  readonly boneEdit: boolean;
  readonly poseMode: boolean;
  readonly weight: PaintWeightHandle | null;
  readonly tree: readonly BoneNode[];
  readonly restPoint: { readonly x: number; readonly y: number } | null;
  readonly superPick: boolean;
  /** 绑定拾取态：'part' 时非目标实例压暗成底图（复用 superPick 的 alphaOf 通道）。 */
  readonly bindPickMode?: 'bone' | 'part' | null;
  /** 参考图（M3-09）：底图在实例之前画；定标中再叠三条虚线。 */
  readonly refView?: PaintRefView | null;
  readonly superHot: SuperHot | null;
  /** 绑定拾取的悬停候选（骨 / 实例）。 */
  readonly bindHot?: SuperHot | null;
  /** 引力场开启时光标位置（CSS px）；只画半径圈。 */
  readonly fieldCursor?: { readonly x: number; readonly y: number } | null;
  readonly fieldOn?: boolean;
  readonly fieldR?: number;
  /** ⑩ 实色预览：对象态满不透明；编辑态强制当前件 0.6、其余 0.18（勾选框在编辑态禁用）。 */
  readonly solid?: boolean;
  readonly marquee: { readonly a: { readonly x: number; readonly y: number }; readonly b: { readonly x: number; readonly y: number }; readonly moved: boolean } | null;
  readonly createPreview: (ctx: CanvasRenderingContext2D, cam: Viewport) => void;
}

/** 一帧画完，返回当前骨段与部件盒（指针命中与选择框共用这份）。 */
export function drawPaintScene(options: PaintSceneOptions): {
  readonly sticks: readonly Stick[];
  readonly boxes: readonly { readonly id: string; readonly box: Box }[];
} {
  const { ctx, pose, width, height, cam, showBones, createTool, objectMode, edit, part, parts } = options;
  const view = options.previewPart == null ? options.view : { ...options.view, parts: [...options.view.parts, options.previewPart] };
  drawBackdrop(ctx, width, height, cam, { grid: options.showGrid, axes: options.showAxes });
  const refView = options.refView ?? null;
  if (refView !== null) {
    const drawOptions = { ref: refView.ref, img: refView.img, natural: { w: refView.w, h: refView.h }, cam, width, height, show: refView.show, alpha: refView.alpha };
    drawRefImage(ctx, drawOptions);
    if (refView.cal !== null) drawCalLines(ctx, { ...drawOptions, cal: refView.cal });
  }
  drawInstanceLayer(ctx, view, pose, cam, options);
  const sticks = boneSticksOf(view, pose);
  const boxes = figPartBoxes(view, pose);
  // ⑦ 对象态不画骨点骨线（draw 的对象态骨架只在选中骨时给）；只有建骨工具临时要看落点。
  if ((showBones || createTool === 'bone') && !(objectMode && createTool !== 'bone')) {
    const highlighted = options.selBones.length > 0 ? options.selBones : (options.bone === null ? [] : [options.bone]);
    drawBonesMode(ctx, {
      view, cam, sticks, tree: options.tree, bone: options.bone, bones: highlighted,
      boneEdit: options.boneEdit, poseMode: options.poseMode, weight: options.weight, restPoint: options.restPoint,
    });
    if (!objectMode) {
      options.createPreview(ctx, cam);
      return { sticks, boxes };
    }
  }
  if (edit) {
    drawEditOverlay(ctx, view, options, cam);
    return { sticks, boxes };
  }
  drawObjectSelection(ctx, view, part, parts, cam, objectMode ? options.selBones : []);
  // 绑定指示虚线：已绑部件 → 所绑骨关节（对象态才画，编辑态看线点）。
  if (objectMode) {
    drawBindLinks(ctx, boxes, sticks, new Map(view.parts.filter((item) => item.bone != null).map((item) => [item.id, item.bone ?? null] as const)), cam);
  }
  drawPickOverlay(ctx, view, options, cam, sticks, width);
  if (options.marquee !== null && options.marquee.moved) drawMarquee(ctx, options.marquee.a, options.marquee.b, cam);
  drawFieldCircle(ctx, options, width, height);
  options.createPreview(ctx, cam);
  return { sticks, boxes };
}

/** 实例层：压暗通道（超级选择 / 绑定拾取）+ ⑩ 实色 / 编辑态 0.6 半透明。 */
function drawInstanceLayer(
  ctx: CanvasRenderingContext2D,
  view: CanvasProto,
  pose: Readonly<Record<string, number>>,
  cam: Viewport,
  options: PaintSceneOptions,
): void {
  const hotPart = options.superPick ? (options.superHot?.part ?? null) : null;
  const hotBone = options.superPick ? (options.superHot?.bone ?? null) : null;
  // 绑定拾取「点实例」：没悬停时全压暗，悬停到的那块保持 1（与 superPick 同一套观感）。
  const bindPartHot = options.bindPickMode === 'part' ? (options.bindHot?.part ?? null) : null;
  const keepPart = hotPart ?? bindPartHot;
  const dimmed = options.superPick || options.bindPickMode === 'part';
  const hotIds = keepPart === null ? new Set<string>() : new Set(expandGroupIdsOf(view, [keepPart]));
  const alphaOf = (item: Part): number => {
    if (dimmed) return hotIds.has(item.id) ? 1 : 0.2;
    // ⑩ 编辑态非实色：当前件 0.6、其余 0.18，叠放层级看得清；对象态实色 1。
    if (options.solid) return 1;
    if (options.edit) return item.id === options.part ? 0.6 : 0.18;
    return 1;
  };
  ctx.save();
  ctx.translate(cam.ox, cam.oy);
  ctx.scale(cam.scale, cam.scale);
  drawFig(view, pose, contextRaster(ctx), world(0, 0), undefined, { alphaOf });
  ctx.restore();
}

/** 编辑态叠加：⑧ 轮廓打底 + 选中边压黄、点、面选择。 */
function drawEditOverlay(
  ctx: CanvasRenderingContext2D,
  view: CanvasProto,
  options: PaintSceneOptions,
  cam: Viewport,
): void {
  const handles = options.part === null || lockedPart(view, options.part) || hiddenPart(view, options.part)
    ? null
    : partHandlesOf(view, options.part);
  if (handles === null || handles.points === null) return;
  // ⑧ 轮廓打底（全部边淡蓝）+ 选中边压黄；照 draw editGeometry 的色 / 线宽。
  if (handles.edges !== null) {
    const picked = new Set<number>();
    if (options.editSub === 'edge' && options.edges !== null) {
      for (const [a, b] of options.edges) { picked.add(a); picked.add(b); }
    }
    drawEdgesOutline(ctx, handles.points, handles.edges, picked, cam);
  }
  drawPoints(ctx, handles.points, options.editSub === 'point' ? options.point : null, cam,
    options.editSub === 'point' ? options.point2 : null);
  if (options.editSub === 'face') {
    for (const index of options.faces) {
      const face = handles.faces?.[index];
      if (face !== undefined) drawFacePick(ctx, handles.points, face, cam);
    }
  }
}

/** 拾取叠加：绑定悬停 / 超级选择框、标签、十字丝。 */
function drawPickOverlay(
  ctx: CanvasRenderingContext2D,
  view: CanvasProto,
  options: PaintSceneOptions,
  cam: Viewport,
  sticks: readonly Stick[],
  width: number,
): void {
  const hotPart = options.superPick ? (options.superHot?.part ?? null) : null;
  const hotBone = options.superPick ? (options.superHot?.bone ?? null) : null;
  const bindHot = options.bindHot ?? null;
  if (bindHot !== null) {
    if (bindHot.part !== null) {
      const groupIds = expandGroupIdsOf(view, [bindHot.part]);
      drawSuperPickBox(ctx, groupObbOf(view, groupIds), cam);
      const hit = view.parts.find((item) => item.id === bindHot.part);
      drawSuperPickLabel(ctx, `实例 · ${hit?.name ?? bindHot.part}`, bindHot, cam, width);
    } else if (bindHot.bone !== null) {
      drawSuperPickBone(ctx, sticks.find((item) => item.id === bindHot.bone) ?? null, cam);
      drawSuperPickLabel(ctx, `骨 · ${bindHot.bone}`, bindHot, cam, width);
    }
  }
  if (hotPart !== null) {
    const groupIds = expandGroupIdsOf(view, [hotPart]);
    drawSuperPickBox(ctx, groupObbOf(view, groupIds), cam);
    if (options.superHot !== null) {
      const hit = view.parts.find((item) => item.id === hotPart);
      const label = groupIds.length > 1 ? `组合 · ${groupIds.length} 个` : (hit?.name ?? hotPart);
      drawSuperPickLabel(ctx, label, options.superHot, cam, width);
    }
  }
  if (hotBone !== null) {
    drawSuperPickBone(ctx, sticks.find((item) => item.id === hotBone) ?? null, cam);
    if (options.superHot !== null) drawSuperPickLabel(ctx, `骨 · ${hotBone}`, options.superHot, cam, width);
  }
  if (hotPart === null && hotBone === null && options.superHot !== null) {
    drawSuperPickCrosshair(ctx, options.superHot, cam);
  }
}

/** 引力场半径圈（draw 的 drawField）：编辑态开 field，光标处虚线圈 = 实际带动半径。 */
function drawFieldCircle(ctx: CanvasRenderingContext2D, options: PaintSceneOptions, width: number, height: number): void {
  if (!options.fieldOn || !options.edit) return;
  const cursor = options.fieldCursor ?? null;
  if (cursor === null) return;
  const rpx = fieldRadiusPx(options.fieldR ?? 14, width, height);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cursor.x, cursor.y, Math.max(4, rpx), 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(120,225,185,.7)';
  ctx.setLineDash([5, 4]);
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();
}
