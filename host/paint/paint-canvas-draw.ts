// 画布拉出来的两段纯动作：双击插点、归点叠加层。
// 只读传进来的 proto / view，不持有画布状态；画布只负责把当前值递进来。
import type { MouseEvent } from 'react';
import type { CanvasProto } from './paint-canvas-geom.ts';
import type { Viewport } from '../app/canvas/view.ts';
import type { BoneNode, Stick } from '../../runtime/bones.ts';
import type { WeightView } from '../../runtime/weights.ts';
import type { PaintCreateTool } from './paint-create.ts';
import type { PaintEditSub } from './paint-points.ts';
import { partHandlesOf } from './paint-geom.ts';
import { hitEdge } from './paint-points.ts';
import type { PaintWeightHandle } from './usePaintWeight.ts';
import { drawWeightOverlay } from './paint-weight-overlay.ts';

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
  });
}
