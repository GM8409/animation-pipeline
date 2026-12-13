// 画布这一帧：底色 / 实例 / 骨 / 编辑叠加 / 对象选择 / 超级选择预览。
//
// 从 `PaintCanvas` 的 effect 里搬出来，只为让画布文件守 400 行；这里不持有状态，
// 只按传入的 proto、视图与 hot 画一次，并把命中要用的骨段与部件盒交回调用方。
import type { Part } from '../../../contract/fig-types.ts';
import type { Viewport } from '../../app/canvas/view.ts';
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
import { drawEdgePick, drawFacePick, drawPoints } from './paint-overlay.ts';
import { drawMarquee, drawObjectSelection } from './paint-overlay-sel.ts';
import { drawSuperPickBone, drawSuperPickBox, drawSuperPickCrosshair, drawSuperPickLabel } from './paint-overlay-pick.ts';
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
  /** 参考图（M3-09）：底图在实例之前画；定标中再叠三条虚线。 */
  readonly refView?: PaintRefView | null;
  readonly superHot: SuperHot | null;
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
  const hotPart = options.superPick ? (options.superHot?.part ?? null) : null;
  const hotBone = options.superPick ? (options.superHot?.bone ?? null) : null;
  const hotIds = hotPart === null ? new Set<string>() : new Set(expandGroupIdsOf(view, [hotPart]));
  ctx.save();
  ctx.translate(cam.ox, cam.oy);
  ctx.scale(cam.scale, cam.scale);
  drawFig(view, pose, contextRaster(ctx), world(0, 0), undefined,
    options.superPick ? { alphaOf: (item) => (hotIds.has(item.id) ? 1 : 0.2) } : undefined);
  ctx.restore();
  const sticks = boneSticksOf(view, pose);
  const boxes = figPartBoxes(view, pose);
  if (showBones || createTool === 'bone') {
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
    const handles = part === null || lockedPart(view, part) || hiddenPart(view, part) ? null : partHandlesOf(view, part);
    if (handles !== null && handles.points !== null) {
      drawPoints(ctx, handles.points, options.editSub === 'point' ? options.point : null, cam,
        options.editSub === 'point' ? options.point2 : null);
      if (options.editSub === 'edge' && options.edges !== null) {
        for (const item of options.edges) drawEdgePick(ctx, handles.points, item, cam);
      }
      if (options.editSub === 'face') {
        for (const index of options.faces) {
          const face = handles.faces?.[index];
          if (face !== undefined) drawFacePick(ctx, handles.points, face, cam);
        }
      }
    }
    return { sticks, boxes };
  }
  drawObjectSelection(ctx, view, part, parts, cam, objectMode ? options.selBones : []);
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
  if (options.marquee !== null && options.marquee.moved) drawMarquee(ctx, options.marquee.a, options.marquee.b, cam);
  options.createPreview(ctx, cam);
  return { sticks, boxes };
}
