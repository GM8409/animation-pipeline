// M3-09 参考图的**形状**（类型只放这里：画布、坞、钩子三边都读它，谁也别从谁那里借）。
import type { ProjectRef } from '../../../contract/schema/index.ts';

/** 三线定标的进度（图像像素；未点的为 null）。 */
export interface PaintCal {
  readonly step: 'top' | 'bottom' | 'center';
  readonly top: number | null;
  readonly bottom: number | null;
  readonly center: number | null;
}

/** 画布拿到的那一包参考图（一个 prop，免得画布再长五个参数）。 */
export interface PaintRefView {
  readonly ref: ProjectRef | null;
  readonly img: CanvasImageSource | null;
  readonly w: number;
  readonly h: number;
  readonly show: boolean;
  readonly alpha: number;
  readonly cal: PaintCal | null;
  readonly onCalAt: (image: { readonly x: number; readonly y: number }) => void;
}
