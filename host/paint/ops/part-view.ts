// 部件在宿主 UI 里的展示 / 面板注册表：按画法穷尽，新增 Paint 成员漏登记会直接编译报错。
// 图层行、对象态部件列表、实例属性面板都从这里取 label / swatch / summary / panel 归属，不再自己按 paint.type 分支。
import type { Part } from '../../../contract/fig-types.ts';
import { PART_KIND_META } from '../../../contract/schema/part-kinds.ts';

type Paint = Part['paint'];
type PaintOf<T extends Paint['type']> = Extract<Paint, { readonly type: T }>;

/** 对象态属性面板里该画法挂哪块字段组件（组件本体在 host/paint/canvas/PartPanels.tsx）。 */
export type PartUiPanel = 'shape' | 'paint' | 'none';

export interface PartUiEntry<P extends Paint = Paint> {
  readonly label: string;
  readonly panel: PartUiPanel;
  /** 面板底部的只读说明（目前只有手绘有）。 */
  readonly note?: string;
  readonly swatch: (paint: P) => string;
  readonly summary: (paint: P) => string;
}

type PartUiTable = { readonly [T in Paint['type']]: PartUiEntry<PaintOf<T>> };

const DEFAULT_SWATCH = '#5b7fae';
const PAINT_NOTE = '手绘实例是一组笔迹，不可编辑点线面；对象模式可整体移动、拖角缩放。要加笔迹就进编辑态选中它再点手绘继续画。';

/** 画法 → 宿主展示与面板归属表；用映射类型强制覆盖 Paint 的每种 type。 */
export const PART_UI: PartUiTable = {
  paint: {
    label: PART_KIND_META.paint.label,
    panel: 'paint',
    note: PAINT_NOTE,
    swatch: (paint) => paint.strokes[0]?.color ?? DEFAULT_SWATCH,
    summary: (paint) => `${paint.strokes.length} 笔`,
  },
  shape: {
    label: PART_KIND_META.shape.label,
    panel: 'shape',
    swatch: (paint) => paint.fill ?? paint.stroke ?? DEFAULT_SWATCH,
    summary: (paint) => {
      if (paint.points !== undefined) return paint.faces !== undefined ? `${paint.faces.length} 面` : `${paint.points.length} 点`;
      return paint.radius !== undefined ? '圆角' : '矩形';
    },
  },
  text: {
    label: PART_KIND_META.text.label,
    panel: 'none',
    swatch: (paint) => paint.fill ?? DEFAULT_SWATCH,
    summary: () => PART_KIND_META.text.label,
  },
  media: {
    label: PART_KIND_META.media.label,
    panel: 'none',
    swatch: () => DEFAULT_SWATCH,
    summary: () => PART_KIND_META.media.label,
  },
};

/** 按画法取宿主 UI 注册项（调用点是通用 Paint，具体窄化由表项内部完成）。 */
export function partUiOf(paint: Paint): PartUiEntry {
  return PART_UI[paint.type] as unknown as PartUiEntry;
}

/** 图层行色块 / 部件列表色块：手绘取第一笔颜色，几何 / 文字取填色或描边，图片用默认色。 */
export function partSwatchOf(paint: Paint | undefined): string {
  if (paint === undefined) return DEFAULT_SWATCH;
  return partUiOf(paint).swatch(paint);
}

/** 类型短词：手绘报笔数，几何报点 / 面数或盒形状，文字 / 图片取契约短名。 */
export function partSummaryOf(paint: Paint | undefined): string {
  if (paint === undefined) return PART_UI.shape.label;
  return partUiOf(paint).summary(paint);
}