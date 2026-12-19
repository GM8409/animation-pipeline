// `PartBox` 的入参类型与"从原型里取出这块实例样式"的那一步（P2：从 `PartBox.tsx` 切出）。
//
// 取数放在这里而不是组件里，是因为四个字段块（填色 / 描边 / 点状态 / 外壳）都要读同一份推导：
// 盒、`paint`、色板、当前 token、平滑百分比、面数。推导只做一次，谁也别自己再算。
import type { ReactNode } from 'react';
import type { Box } from '../../../contract/types.ts';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import type { Part, FigProto } from '../../../contract/fig-types.ts';
import { parseColor } from '../ops/paint-color.ts';
import { partUiOf } from '../ops/part-view.ts';
import { paletteOf } from '../../../runtime/interpreters/fig-palette.ts';
import type { Rgba } from '../ops/paint-color.ts';

type PaintShape = Part['paint'];
type ShapePaint = Extract<PaintShape, { type: 'shape' }>;

export interface PartStyle {
  readonly fill?: string | null;
  readonly stroke?: string | null;
  readonly lineWidth?: number | null;
  readonly tension?: number | null;
}

export type PartBoxProps = {
  readonly found: { readonly proto: Prototype; readonly path: string };
  readonly part: string;
  readonly onBox: (part: string, box: Box) => void;
  /** 盒 / 圆角数值输入：显示先走预览替身（实时变），落盘防抖（Commit）再写。 */
  readonly onBoxPreview?: (part: string, box: Box) => void;
  readonly onBoxCommit?: (part: string, box: Box) => void;
  readonly onRadius: (part: string, radius: number) => void;
  readonly onRadiusPreview?: (part: string, radius: number) => void;
  readonly onRadiusCommit?: (part: string, radius: number) => void;
  readonly onStyle: (part: string, style: PartStyle) => void;
  /** 滑杆预览（平滑 / 填充透明度）：拖动只进预览，松手一条 style 落盘；色板/色块/线宽不走这里。 */
  readonly onStylePreview?: (part: string, style: PartStyle) => void;
  readonly onStyleCommit?: (part: string, style: PartStyle) => void;
  /** 素材自带透明度（M3-07）：拖动中只改本地预览（不写盘）。 */
  readonly onAlpha?: (part: string, alpha: number) => void;
  /** 松手：把最终值写一次盘（一次编辑 = 一步撤销）。 */
  readonly onAlphaEnd?: (part: string, alpha: number) => void;
  readonly onRename: (part: string, name: string | null) => void;
  readonly onDelete: (part: string) => void;
  /** 解除这块实例的绑定：`bone` 给了只断这一根；几何停在原处，不再跟姿态。 */
  readonly onUnbind?: (part: string, bone?: string | null) => void;
  readonly deleteAction?: { readonly enabled: boolean; readonly reason: string };
  /** 对象态拆面拾取（M1-09）：进拾取后点这块上的面拆成新部件。 */
  readonly facePick?: string | null;
  readonly onSplitFacePick?: (part: string) => void;
};

/** 按画法面板组件（PartPanels.tsx）共用的入参：公共的透明度 / 绑定区由 PartBox 以 afterStyle 塞回原位置。 */
export interface PartPanelProps {
  readonly part: string;
  readonly paint: PartPaint;
  readonly shape: ShapePaint | null;
  readonly afterStyle: ReactNode;
  readonly note?: string;
  readonly onRadius: PartBoxProps['onRadius'];
  readonly onRadiusPreview?: PartBoxProps['onRadiusPreview'];
  readonly onRadiusCommit?: PartBoxProps['onRadiusCommit'];
  readonly onStyle: PartBoxProps['onStyle'];
  readonly onStylePreview?: PartBoxProps['onStylePreview'];
  readonly onStyleCommit?: PartBoxProps['onStyleCommit'];
  readonly facePick?: PartBoxProps['facePick'];
  readonly onSplitFacePick?: PartBoxProps['onSplitFacePick'];
  readonly onDelete: PartBoxProps['onDelete'];
  readonly deleteAction?: PartBoxProps['deleteAction'];
}

/** 样式四件块共用的推导结果；`shape === null` 表示这块不是 polygon（没有填色/描边）。 */
export type PartPaint = {
  /** 已收窄成 fig 的原型：字段块要读骨/部件（权重、拆面）。 */
  readonly proto: FigProto;
  readonly shape: ShapePaint | null;
  readonly fill: Rgba;
  readonly stroke: Rgba | null;
  readonly token: string;
  readonly palette: Readonly<Record<string, string>>;
  readonly tensionPct: number;
  readonly faceCount: number;
};

/** 一块实例的样式推导；`undefined` = 不是 fig 素材 / 没有这块实例。 */
export function paintOf(found: PartBoxProps['found'], part: string): PartPaint | undefined {
  if (found.proto.engine !== 'fig') return undefined;
  const def = found.proto.parts.find((item) => item.id === part);
  if (def === undefined) return undefined;
  const shape = partUiOf(def.paint).panel === 'shape' ? (def.paint as ShapePaint) : null;
  const palette = paletteOf(found.proto);
  return {
    proto: found.proto,
    shape,
    fill: parseColor(shape?.fill) ?? parseColor('#e8e8ef')!,
    stroke: parseColor(shape?.stroke),
    // 色板（M3-06）：draw `#fillToken` 只在 fill 本身就是 token 时选中它；选中后写的是
    // 色值 + α，与 draw 的 `withAlpha(colorOf(v), fillAlphaOf(sh))` 同一口径。
    token: shape?.fill !== undefined && palette[shape.fill] !== undefined ? shape.fill : '',
    palette,
    tensionPct: Math.round(((shape?.tension ?? 0) / 1.6) * 50),
    faceCount: shape === null ? 0 : (shape.faces?.length ?? (shape.points !== undefined && shape.wires === undefined ? 1 : 0)),
  };
}
