// 参考图的**形状**（类型只放这里：画布、坞、钩子三边都读它，谁也别从谁那里借）。
import type { ProjectRef } from '../../../contract/schema/index.ts';
import type { Box } from '../../../contract/types.ts';
import type { RefLayer } from '../../../contract/schema/fig-layer.ts';

/** 三线定标的进度（旧工程级参考图的只读兼容换算；图像像素；未点的为 null）。 */
export interface PaintCal {
  readonly step: 'top' | 'bottom' | 'center';
  readonly top: number | null;
  readonly bottom: number | null;
  readonly center: number | null;
}

/** 参考框四角。 */
export type RefCorner = 'nw' | 'ne' | 'se' | 'sw';

/** 一张已加载的参考图层图片。 */
export interface PaintRefLayerImage {
  readonly layer: RefLayer;
  readonly img: HTMLImageElement;
  readonly w: number;
  readonly h: number;
}

/** 旧工程级 `project.ref`（只读兼容；新流程走参考图层）。 */
export interface PaintRefLegacyView {
  readonly ref: ProjectRef;
  readonly img: HTMLImageElement | null;
  readonly w: number;
  readonly h: number;
}

/** 已上传、等待在画布拖虚线框落位的待定参考图。 */
export interface PaintRefPendingView {
  readonly img: HTMLImageElement;
  readonly w: number;
  readonly h: number;
  readonly name: string;
}

/** 画布拿到的那一包参考图（一个 prop，免得画布再长一堆参数）。 */
export interface PaintRefView {
  readonly layers: readonly PaintRefLayerImage[];
  /** 当前选中的参考图层 id（普通层 / 没选 = null），用于虚线框与手柄。 */
  readonly activeLayerId: string | null;
  readonly legacy: PaintRefLegacyView | null;
  readonly pending: PaintRefPendingView | null;
}

/** 画布上正在进行的参考图拖动（只活在指针会话里，不落盘）。 */
export type RefDragState =
  | { readonly kind: 'place'; readonly start: { readonly x: number; readonly y: number }; readonly box: Box }
  | { readonly kind: 'move'; readonly layerId: string; readonly start: { readonly x: number; readonly y: number }; readonly box0: Box; readonly box: Box; readonly changed: boolean }
  | { readonly kind: 'resize'; readonly layerId: string; readonly corner: RefCorner; readonly box0: Box; readonly box: Box; readonly changed: boolean };