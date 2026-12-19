// 运行时 part-kind 注册表的处理项契约：每种 Paint['type'] 必须登记自己的绘制 / 色板 / 笔迹 / 变换 / 样式处理。
// 表本身在 `part-kind.ts`，按 `Paint['type']` 映射写全强制穷尽。
import type { Box, Raster } from '../../../contract/types.ts';
import type { Paint, Part } from '../../../contract/schema/fig.ts';
import type { ShapeTextureOf } from '../fig-texture.ts';
import type { Stroke } from '../fig-stroke-ops.ts';

export type PaintOf<T extends Paint['type']> = Extract<Paint, { readonly type: T }>;
export type PartOf<T extends Paint['type']> = Part & { readonly paint: PaintOf<T> };

/** 运行时细化后的部件能力：同一种画法里 path / 无点集等差异在这里落到具体实例。 */
export interface RuntimeAbilities {
  /** 点 / 线 / 面几何编辑（path 没有可编辑点集）。 */
  readonly geometry: boolean;
  /** 可展开成几何网格并参与蒙皮 / 布尔 / 合并（含紧凑矩形，path 与其余画法不算）。 */
  readonly mesh: boolean;
  readonly brushEdit: boolean;
  readonly strokes: boolean;
  /** 手绘实例：没有几何盒面，内容只有笔迹，擦空后整块删除。 */
  readonly strokeOnly: boolean;
  /** 可绑逐点权重（需要显式点集）。 */
  readonly weights: boolean;
  readonly texture: boolean;
  /** 可改盒（path 不行；其余可改盒 / 平移）。 */
  readonly rebox: boolean;
  readonly rotate: boolean;
  readonly scale: boolean;
  /** 填色 / 描边 / 线宽 / 平滑 / 纹理样式编辑。 */
  readonly style: boolean;
  readonly palette: boolean;
}

/** 实例样式编辑的字段（`fig-part-style.ts` 的 validate 与写回分开）。 */
export interface PartStyleEdit {
  readonly fill?: string | null;
  readonly stroke?: string | null;
  readonly lineWidth?: number | null;
  readonly tension?: number | null;
  readonly texture?: ShapeTextureOf | null;
}

export interface RotateCtx {
  /** 绕支点旋转后，原始几何要平移的量（世界 / 骨局部坐标）。 */
  readonly dx: number;
  readonly dy: number;
}

export interface ScaleCtx {
  readonly factor: number;
  readonly origin: readonly [number, number];
}

export interface TransformResult<P extends Paint> {
  readonly box: Box;
  readonly paint: P;
}

export interface PartKindDef<T extends Paint['type']> {
  /** 按实例细化能力（type 级别之上再看 path / points 等）。 */
  readonly abilities: (part: PartOf<T>) => RuntimeAbilities;
  /** 画布落笔分支。 */
  readonly draw: (part: PartOf<T>, raster: Raster, label: string | undefined) => void;
  /** 色板：扫 token / 换成色值。 */
  readonly palette: {
    readonly hasToken: (paint: PaintOf<T>, isToken: (value: string | undefined) => boolean) => boolean;
    readonly resolve: (paint: PaintOf<T>, color: (value: string | undefined) => string | undefined) => PaintOf<T>;
  };
  /** 手绘笔迹读写；没有笔迹能力的画法为 null。 */
  readonly strokes: {
    readonly read: (part: PartOf<T>) => readonly Stroke[];
    readonly append: (part: PartOf<T>, extra: readonly Stroke[]) => PartOf<T>;
    /** 返回 null = 擦空后删整块（仅手绘实例）。 */
    readonly erase: (part: PartOf<T>, remaining: readonly Stroke[]) => PartOf<T> | null;
  } | null;
  /** 盒变化后的 paint 重映射（pivot 平移由外层统一做）。 */
  readonly rebox: (paint: PaintOf<T>, oldBox: Box, box: Box) => PaintOf<T>;
  /** 刚性旋转的几何部分；不支持为 null。 */
  readonly rotate: ((part: PartOf<T>, ctx: RotateCtx) => TransformResult<PaintOf<T>> | null) | null;
  /** 等比缩放的几何部分；不支持为 null。 */
  readonly scale: ((part: PartOf<T>, ctx: ScaleCtx) => TransformResult<PaintOf<T>> | null) | null;
  /** 实例样式编辑；不支持为 null。 `partId` 只用于报错文案。 */
  readonly style: ((paint: PaintOf<T>, edit: PartStyleEdit, partId: string) => PaintOf<T>) | null;
  /** 显式点集（部件坐标）；没有可编辑点集的画法为 null。 */
  readonly points: ((part: PartOf<T>) => readonly (readonly [number, number])[] | undefined) | null;
  /** 静息位图纹理；不支持纹理的画法为 null。 */
  readonly texture: ((part: PartOf<T>) => ShapeTextureOf | undefined) | null;
  /** 旧坐标迁移：把部件几何按 (dx, dy) 平移并返回新盒 / 新 paint（rot / pivot 由外层处理）。 */
  readonly bake: (part: PartOf<T>, dx: number, dy: number) => TransformResult<PaintOf<T>>;
}