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
import type { TextureResolver } from '../../components/canvas/raster2d.ts';
import { drawBackdrop } from './backdrop.ts';
import { drawPaintRefs } from './paint-canvas-ref-layers.ts';
import type { PaintRefView, RefDragState } from './paint-ref-types.ts';
import { drawEdgesOutline, drawFacePick, drawPoints } from './paint-overlay.ts';
import { drawMarquee, drawObjectSelection } from './paint-overlay-sel.ts';
import { drawSuperPickBone, drawSuperPickBox, drawSuperPickCrosshair, drawSuperPickLabel } from './paint-overlay-pick.ts';
import { drawBindLinks, drawBindPick, bindPickFroms, bindPartCenter, bindBoneMid, boundBonesOf } from './paint-overlay-bind.ts';
import type { BindLink } from './paint-overlay-bind.ts';
import { fieldRadiusPx } from './paint-canvas-field.ts';
import { drawBonesMode } from './paint-canvas-draw.ts';
import { editBoneScopeIds, partInScope } from './paint-scope.ts';
import { hiddenPart, lockedPart } from './paint-canvas-down.ts';
import { partHandlesOf } from './paint-geom.ts';
import { groupObbOf } from './paint-canvas-rotate.ts';
import { editViewOf, emptyEditView } from './paint-test-edit.ts';
import type { PaintEditView, PaintFieldView } from './paint-test-edit.ts';
import type { PaintAddMode, PaintEditSub } from './paint-points.ts';
import type { PaintWeightHandle } from '../hooks/usePaintWeight.ts';
import { BRUSH_WIDTH_DEFAULT, eraserScreenRadiusOf } from '../ops/paint-brush-metrics.ts';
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
  /** 待定实例 id：创建态给它画真实几何顶点（与编辑态点同观感）；null = 没有待定件。 */
  readonly pendingId?: string | null;
  /** 本帧为待定件画出的顶点（世界坐标）回给测试钩子；没画 = null。 */
  readonly onCreatePoints?: (points: readonly { readonly x: number; readonly y: number }[] | null) => void;
  /** 编辑态点 / 边 / 面快照回给测试钩子：每帧开头先给 null，编辑叠加层再覆盖；非编辑态停在 null。 */
  readonly onEditView?: (view: PaintEditView | null) => void;
  /** 引力场半径圈这一帧真的画出去时回给测试钩子；没画 = null。 */
  readonly onFieldView?: (view: PaintFieldView | null) => void;
  readonly part: string | null;
  readonly parts: readonly string[];
  readonly point: number | null;
  readonly point2: number | null;
  /** 编辑态多选点全集（框选可超过两点）。 */
  readonly points?: readonly number[];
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
  readonly bindPickMode?: 'bone' | 'part' | 'relChild' | 'relParent' | null;
  /** 参考图（M3-09 → 参考图层）：底图在实例之前画；待定框定 / 选中框也走这一通道。 */
  readonly refView?: PaintRefView | null;
  /** 参考图拖动预览（拖框放置 / 平移 / 拖角缩放）：只活在一帧绘制里，不落盘。 */
  readonly refDrag?: RefDragState | null;
  /** 静息纹理位图解析器（按资产路径取已加载图片）；不传 = 位图纹理暂不显示，手绘仍走贴图。 */
  readonly textureOf?: TextureResolver;
  readonly superHot: SuperHot | null;
  /** 绑定拾取的悬停候选（骨 / 实例）。 */
  readonly bindHot?: SuperHot | null;
  /** 引力场开启时光标位置（CSS px）；只画半径圈。 */
  readonly fieldCursor?: { readonly x: number; readonly y: number } | null;
  readonly fieldOn?: boolean;
  readonly fieldR?: number;
  /** 橡皮开启时光标位置（CSS px）与窗口归一粗细；只画实际擦除半径的虚线圈。 */
  readonly eraserCursor?: { readonly x: number; readonly y: number } | null;
  readonly eraseActive?: boolean;
  readonly eraserWidth?: number;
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
  // 每帧开头先清编辑快照：骨架 / 对象 / 各早退分支都不留上一帧旧值，编辑叠加层再覆盖。
  options.onEditView?.(null);
  options.onFieldView?.(null);
  const view = options.previewPart == null ? options.view : { ...options.view, parts: [...options.view.parts, options.previewPart] };
  // 画布此刻的变换是基础变换（dpr）：CSS px → 后备像素。实例层叠了相机缩放后，
  // 样式描边要把线宽反算回来才能保持屏幕像素恒定（不能跟着世界/相机缩放变粗）。
  const base = ctx.getTransform();
  const cssScale = Math.hypot(base.a, base.b) || 1;
  drawBackdrop(ctx, width, height, cam, { grid: options.showGrid, axes: options.showAxes });
  const refView = options.refView ?? null;
  if (refView !== null) drawPaintRefs(ctx, refView, options.refDrag ?? null, cam, width, height);
  // 编辑 · 骨作用域：当前选中骨所在整棵树；其它骨树骨架与部件不画、也点不到（draw editBoneScopeIds）。
  const highlighted = options.selBones.length > 0 ? options.selBones : (options.bone === null ? [] : [options.bone]);
  const scopeIds = options.boneEdit ? editBoneScopeIds(view, highlighted) : null;
  const scopeSet = scopeIds === null ? null : new Set(scopeIds);
  const scopePartIds = scopeSet === null
    ? null
    : new Set(view.parts.filter((part) => partInScope(part, scopeSet)).map((part) => part.id));
  drawInstanceLayer(ctx, view, pose, cam, options, scopeSet, cssScale);
  const sticks = boneSticksOf(view, pose).filter((stick) => scopeSet === null || scopeSet.has(stick.id));
  const boxes = figPartBoxes(view, pose).filter((box) => scopePartIds === null || scopePartIds.has(box.id));
  // ⑦ 骨架覆盖层：骨架态 / 编辑·骨架 / **对象态（实例态）** 都可见（draw `drawSkeletonOverlay`：
  //    对象态没有选中骨时压淡到 0.72，选中后恢复实色；只有建骨工具临时要看落点也走这里）。
  //    以前这里把对象态整支跳过（`!(objectMode && createTool !== 'bone')`），实例态下骨就看不见了。
  if (showBones || createTool === 'bone') {
    const dimObject = objectMode && highlighted.length === 0;
    // 骨架覆盖层的绑定虚线：对象态只给选中骨画；编辑·骨 / 骨架态画作用域内全部绑定关系（draw 同口径）。
    if (showBones) {
      const stickIds = new Set(sticks.map((item) => item.id));
      const boxIds = new Set(boxes.map((item) => item.id));
      const wanted = objectMode ? new Set(highlighted.filter((id) => stickIds.has(id))) : null;
      const overlayLinks: BindLink[] = [];
      for (const item of view.parts) {
        if (!boxIds.has(item.id)) continue;
        for (const boneId of boundBonesOf(item)) {
          if (!stickIds.has(boneId)) continue;
          if (wanted !== null && !wanted.has(boneId)) continue;
          overlayLinks.push({ part: item.id, bone: boneId });
        }
      }
      drawBindLinks(ctx, boxes, sticks, overlayLinks, cam, { halo: true, dot: true, skipHaloFor: highlighted });
      if (dimObject) ctx.save();
    }
    if (dimObject) ctx.globalAlpha = 0.72;
    drawBonesMode(ctx, {
      view, cam, sticks, tree: options.tree, bone: options.bone, bones: highlighted,
      boneEdit: options.boneEdit, poseMode: options.poseMode, weight: options.weight, restPoint: options.restPoint,
      visiblePartIds: scopePartIds,
    });
    if (dimObject) ctx.restore();
    if (!objectMode) {
      options.createPreview(ctx, cam);
      drawEraserGhost(ctx, options);
      return { sticks, boxes };
    }
  }
  if (edit) {
    drawEditOverlay(ctx, view, options, cam);
    // 编辑态拖框（点 / 边 / 面多选）：画布在编辑分支早返回，虚线框要在这里补。
    if (options.marquee !== null && options.marquee.moved) drawMarquee(ctx, options.marquee.a, options.marquee.b, cam);
    // 编辑态也画引力场半径圈：以前只在下面的对象态分支调用，编辑里开引力场永远看不到范围。
    drawFieldCircle(ctx, options, width, height);
    drawEraserGhost(ctx, options);
    return { sticks, boxes };
  }
  // 骨架被眼睛按钮藏起来（showBones=false）时，骨的选中框与绑定虚线也一并不画（draw 同口径：骨架不可见 = 覆盖层整支不画）。
  drawObjectSelection(ctx, view, part, parts, cam, objectMode && showBones ? options.selBones : []);
  // 创建态待定件：落件后 / 调圆角·形状·插值点重建期间，把真实几何顶点画出来
  // （创建期圆角是改几何结构的切角，不是渲染期平滑，顶点必须看得见在动）。
  // 观感照编辑态 `drawPoints`：白底深描小圆；只画点，不给编辑态的点选中 / 拖点行为。
  drawPendingPoints(ctx, view, options, cam);
  // 对象态选中实例的绑定指示虚线：每根绑定骨中点 → 实例盒中心，骨中点带钉（draw `bindLinkAnchors`）。
  // 多选组合时画的是整组框，不画单件锚点；骨架藏着时终点不可见，也不画。
  if (objectMode && showBones && part !== null && parts.length <= 1) {
    const selected = view.parts.find((item) => item.id === part);
    if (selected !== undefined) {
      const stickIds = new Set(sticks.map((item) => item.id));
      const links = boundBonesOf(selected)
        .filter((id) => stickIds.has(id))
        .map((bone) => ({ part: part, bone }));
      drawBindLinks(ctx, boxes, sticks, links, cam, { pin: true });
    }
  }
  drawPickOverlay(ctx, view, options, cam, sticks, boxes, width);
  if (options.marquee !== null && options.marquee.moved) drawMarquee(ctx, options.marquee.a, options.marquee.b, cam);
  drawFieldCircle(ctx, options, width, height);
  options.createPreview(ctx, cam);
  drawEraserGhost(ctx, options);
  return { sticks, boxes };
}

/** 实例层：压暗通道（超级选择 / 绑定拾取）+ ⑩ 实色 / 编辑态 0.6 半透明。 */
function drawInstanceLayer(
  ctx: CanvasRenderingContext2D,
  view: CanvasProto,
  pose: Readonly<Record<string, number>>,
  cam: Viewport,
  options: PaintSceneOptions,
  scopeSet: ReadonlySet<string> | null,
  cssScale: number,
): void {
  const hotPart = options.superPick ? (options.superHot?.part ?? null) : null;
  const hotBone = options.superPick ? (options.superHot?.bone ?? null) : null;
  // 绑定拾取「点实例」：没悬停时全压暗，悬停到的那块保持 1（与 superPick 同一套观感）。
  const bindPartHot = options.bindPickMode === 'part' ? (options.bindHot?.part ?? null) : null;
  const keepPart = hotPart ?? bindPartHot;
  const dimmed = options.superPick || options.bindPickMode === 'part';
  const hotIds = keepPart === null ? new Set<string>() : new Set(expandGroupIdsOf(view, [keepPart]));
  // 编辑 · 骨作用域之外的部件整支不画（draw shapeInSpace scope='tree'）；作用域内的部件压到 0.34，
  // 实色预览（solid）压过一切。编辑点/线/面仍是当前件 0.6、其余 0.18；对象态选中 1、其余 0.5。
  const boneEdit = options.edit && options.editSub === 'bone';
  const drawParts = view.parts.filter((item) => partInScope(item, scopeSet));
  const drawView: CanvasProto = { ...view, parts: drawParts };
  const alphaOf = (item: Part): number => {
    if (dimmed) return hotIds.has(item.id) ? 1 : 0.2;
    if (options.solid) return 1;
    if (boneEdit) return 0.34;
    if (options.edit) return item.id === options.part ? 0.6 : 0.18;
    return item.id === options.part ? 1 : 0.5;
  };
  ctx.save();
  ctx.translate(cam.ox, cam.oy);
  ctx.scale(cam.scale, cam.scale);
  drawFig(drawView, pose, contextRaster(ctx, cssScale, options.textureOf), world(0, 0), undefined, { alphaOf });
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
  // 快照与绘制同源：handles 为 null / points 为 null / 空数组都给空快照，每帧回调刷新。
  const snapshot = handles === null || handles.points === null || handles.points.length === 0
    ? emptyEditView(options.part, options.editSub)
    : editViewOf(handles, options, cam);
  options.onEditView?.(snapshot);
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
    options.editSub === 'point' ? options.point2 : null, options.editSub === 'point' ? (options.points ?? []) : []);
  if (options.editSub === 'face') {
    for (const index of options.faces) {
      const face = handles.faces?.[index];
      if (face !== undefined) drawFacePick(ctx, handles.points, face, cam);
    }
  }
}

/**
 * 创建态待定件的真实顶点：对象态选中框之上压一层编辑态同款点（`drawPoints`）。
 * 待定件只活在对象态（编辑态走 `drawEditOverlay`，这里到不了）；没有待定件就只回报 null。
 * 只读 `partHandlesOf` 的显式点集（圆角 / 插值点重建后的那份），不参与命中、不改几何。
 */
function drawPendingPoints(
  ctx: CanvasRenderingContext2D,
  view: CanvasProto,
  options: PaintSceneOptions,
  cam: Viewport,
): void {
  const pendingId = options.pendingId ?? null;
  const handles = pendingId === null ? null : partHandlesOf(view, pendingId);
  const points = handles?.points ?? null;
  options.onCreatePoints?.(points);
  if (points === null || points.length === 0) return;
  drawPoints(ctx, points, null, cam);
}

/** 拾取叠加：绑定悬停指示 / 超级选择框、标签、十字丝。 */
function drawPickOverlay(
  ctx: CanvasRenderingContext2D,
  view: CanvasProto,
  options: PaintSceneOptions,
  cam: Viewport,
  sticks: readonly Stick[],
  boxes: readonly { readonly id: string; readonly box: Box }[],
  width: number,
): void {
  const hotPart = options.superPick ? (options.superHot?.part ?? null) : null;
  const hotBone = options.superPick ? (options.superHot?.bone ?? null) : null;
  const bindHot = options.bindHot ?? null;
  // 绑定拾取指示（draw 的 drawBindPick）：只认 bindPickMode，退出拾取后不用残留的 bindHotRef。
  const bindMode = options.bindPickMode ?? null;
  if (bindMode !== null && bindHot !== null) {
    const froms = bindPickFroms(bindMode, options.parts, options.part, options.selBones, options.bone, boxes, sticks);
    const hotPartId = bindHot.part;
    const hotBoneId = bindHot.bone;
    const to = hotPartId !== null
      ? (bindPartCenter(boxes, hotPartId) ?? { x: bindHot.x, y: bindHot.y })
      : hotBoneId !== null
        ? (bindBoneMid(sticks, hotBoneId) ?? { x: bindHot.x, y: bindHot.y })
        : { x: bindHot.x, y: bindHot.y };
    const hitPart = hotPartId !== null ? view.parts.find((item) => item.id === hotPartId) ?? null : null;
    const label = hotPartId !== null
      ? `实例 · ${hitPart?.name ?? hotPartId}`
      : hotBoneId !== null
        ? `骨 · ${hotBoneId}`
        : '';
    const groupIds = hotPartId !== null ? expandGroupIdsOf(view, [hotPartId]) : [];
    drawBindPick(ctx, froms, {
      to,
      valid: hotPartId !== null || hotBoneId !== null,
      label,
      partObb: hotPartId !== null ? groupObbOf(view, groupIds) : null,
      boneStick: hotBoneId !== null ? sticks.find((item) => item.id === hotBoneId) ?? null : null,
      cursor: { x: bindHot.x, y: bindHot.y },
    }, cam, width);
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
  const r = Math.max(4, fieldRadiusPx(options.fieldR ?? 14, width, height));
  // 先回给测试钩子：这里是真的要落笔画圈，不是另算一份应不应该显示。
  options.onFieldView?.({ x: cursor.x, y: cursor.y, r });
  ctx.save();
  ctx.beginPath();
  ctx.arc(cursor.x, cursor.y, r, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(120,225,185,.7)';
  ctx.setLineDash([5, 4]);
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();
}

/** 橡皮光标圈（draw 的 drawBrushGhost）：屏幕半径与实际擦除一致，悬停 / 拖动都跟随指针。 */
function drawEraserGhost(ctx: CanvasRenderingContext2D, options: PaintSceneOptions): void {
  if (!options.eraseActive) return;
  const cursor = options.eraserCursor ?? null;
  if (cursor === null) return;
  const r = eraserScreenRadiusOf(options.eraserWidth ?? BRUSH_WIDTH_DEFAULT);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cursor.x, cursor.y, r, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255,150,130,.75)';
  ctx.setLineDash([4, 3]);
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();
}
