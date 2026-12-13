// 画布拉出来的两段纯动作：双击插点、归点叠加层。
// 只读传进来的 proto / view，不持有画布状态；画布只负责把当前值递进来。
import type { MouseEvent } from 'react';
import type { CanvasProto } from './paint-canvas-geom.ts';
import type { Viewport } from '../../app/canvas/view.ts';
import type { BoneNode, Stick } from '../../../runtime/bones.ts';
import type { WeightView } from '../../../runtime/weights.ts';
import type { PaintCreateTool } from '../ops/paint-create.ts';
import type { PaintEditSub } from './paint-points.ts';
import { partHandlesOf } from './paint-geom.ts';
import { hitEdge } from './paint-points.ts';
import type { PaintWeightHandle } from '../hooks/usePaintWeight.ts';
import { drawWeightOverlay } from './paint-weight-overlay.ts';
import { drawSticks } from './paint-overlay.ts';
import { drawWeightMarks } from './paint-weight-overlay.ts';
import { boneSticksOf } from '../../../runtime/bones.ts';

export function canvasDoubleClick(
  event: MouseEvent<HTMLCanvasElement>,
  options: {
    readonly createTool: PaintCreateTool | null;
    readonly finishCreate: () => void;
    readonly edit: boolean;
    readonly editSub: PaintEditSub;
    readonly part: string | null;
    readonly proto: CanvasProto;
    readonly cam: Viewport | null;
    readonly localOf: (event: { readonly clientX: number; readonly clientY: number }) => { readonly x: number; readonly y: number } | null;
    readonly onInsertPoint?: (part: string, a: number, b: number, point: readonly [number, number]) => void;
  },
): void {
  if (options.createTool === 'line' || options.createTool === 'poly') {
    options.finishCreate();
    return;
  }
  if (!options.edit || options.editSub !== 'point' || options.part === null) return;
  const local = options.localOf(event);
  if (options.cam === null || local === null) return;
  const handles = partHandlesOf(options.proto, options.part);
  if (handles === null || handles.local === null || handles.edges === null) return;
  const hit = hitEdge(handles.local, handles.edges, local, 8 / options.cam.scale);
  if (hit === null) return;
  const a = handles.local[hit.a]!;
  const b = handles.local[hit.b]!;
  options.onInsertPoint?.(options.part, hit.a, hit.b, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
}

/** 骨架这一档的叠加层：归点笔刷 / 骨线 / 姿态缓冲与前置轮廓（从画布 effect 里搬出来）。 */
export function drawBonesMode(
  ctx: CanvasRenderingContext2D,
  options: {
    readonly view: CanvasProto;
    readonly cam: Viewport;
    readonly sticks: readonly Stick[];
    readonly tree: readonly BoneNode[];
    readonly bone: string | null;
    readonly bones: readonly string[];
    readonly boneEdit: boolean;
    readonly poseMode: boolean;
    readonly weight: PaintWeightHandle | null;
    readonly restPoint: { readonly x: number; readonly y: number } | null;
  },
): void {
  const { cam, bone, bones, weight } = options;
  if (weight === null) {
    drawSticks(ctx, options.sticks, cam, bones);
    return;
  }
  const restStick = boneSticksOf(options.view, {}).find((item) => item.id === bone) ?? null;
  if (options.boneEdit) {
    ctx.save();
    drawWeightLayer(ctx, options.sticks, {
      weight,
      view: weight.view,
      cam,
      tree: options.tree,
      bone,
      unit: options.view.unit ?? 1,
      restPoint: options.restPoint,
      restStick,
      bones,
    });
    ctx.restore();
    return;
  }
  drawSticks(ctx, options.sticks, cam, bones);
  // 姿态态只给检查用的骨缓冲 / 前置轮廓，不叠点状态（draw 同）。
  if (options.poseMode) {
    drawWeightMarks(ctx, {
      view: weight.view,
      cam,
      tree: options.tree,
      bone,
      unit: options.view.unit ?? 1,
      showBuffer: weight.showBuffer,
      showPreOutline: weight.showPreOutline,
      restStick,
      bones,
      sticks: options.sticks,
    });
  }
}

export function drawWeightLayer(
  ctx: CanvasRenderingContext2D,
  sticks: readonly Stick[],
  options: {
    readonly weight: PaintWeightHandle;
    readonly view: WeightView;
    readonly cam: Viewport;
    readonly tree: readonly BoneNode[];
    readonly bone: string | null;
    readonly unit: number;
    readonly restPoint: { readonly x: number; readonly y: number } | null;
    readonly restStick: Stick | null;
    readonly bones?: readonly string[];
  },
): void {
  drawWeightOverlay(ctx, sticks, {
    view: options.view,
    cam: options.cam,
    tree: options.tree,
    bone: options.bone,
    unit: options.unit,
    active: options.weight.active,
    sel: options.weight.sel,
    hover: options.weight.hover,
    brushAt: options.restPoint,
    radius: options.weight.radius,
    showBuffer: options.weight.showBuffer,
    showPreOutline: options.weight.showPreOutline,
    restStick: options.restStick,
    bones: options.bones,
  });
}
