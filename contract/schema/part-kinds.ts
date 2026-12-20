// 部件类型（paint.type）的契约元数据：只放“这种部件天然有什么能力”，不放任何运行时状态。
//
// 登记表按 `Paint['type']` 映射类型穷尽：以后给 Paint 加一种画法，这里漏写会直接编译报错，
// 不会再出现“新增类型后到处搜 `type === 'shape'`”的漏网判断。
// `PART_KIND_META` 是所有能力位的唯一底表：runtime 的 `RuntimeAbilities` 与各画法的按实例细化
// （`partAbilitiesOf`）都从它派生，host 的按钮策略、坞显隐、画笔命中与 `PART_UI` 标签也引用它。
import type { Paint } from './fig.ts';

/** 部件能力位（类型级底表与按实例细化后的运行时能力共用同一套字段）。 */
export interface PartAbilities {
  /** 有点 / 线 / 面拓扑，可进几何编辑（点 / 边 / 面）与引力场。 */
  readonly geometry: boolean;
  /** 可展开成几何网格并参与蒙皮 / 布尔 / 合并（含紧凑矩形，path 与其余画法不算）。 */
  readonly mesh: boolean;
  /** 编辑态选中它可继续手绘（几何挂笔 / 手绘实例追加）。 */
  readonly brushEdit: boolean;
  /** 能承载手绘笔迹（追加 / 擦除）。 */
  readonly strokes: boolean;
  /** 手绘实例：没有几何盒面，内容只有笔迹，擦空后整块删除。 */
  readonly strokeOnly: boolean;
  /** 能绑骨并做逐点权重（归点笔刷）。 */
  readonly weights: boolean;
  /** 能贴静息纹理（参考图抠纹理）。 */
  readonly texture: boolean;
  /** 可改盒（path 不行；其余可改盒 / 平移）。 */
  readonly rebox: boolean;
  /** 支持刚性旋转。 */
  readonly rotate: boolean;
  /** 支持等比缩放。 */
  readonly scale: boolean;
  /** 填色 / 描边 / 线宽 / 平滑 / 纹理样式编辑。 */
  readonly style: boolean;
  /** 参与色板 token 扫描 / 换色。 */
  readonly palette: boolean;
}

/** 一种画法的契约元数据：可读短名 + 类型级能力位底表。 */
export interface PartKindMeta extends PartAbilities {
  /** 可读短名（图层行 / 提示文案用）。 */
  readonly label: string;
}

export const PART_KIND_META = {
  shape: {
    label: '图形',
    geometry: true, mesh: true, brushEdit: true, strokes: true, strokeOnly: false, weights: true,
    texture: true, rebox: true, rotate: true, scale: true, style: true, palette: true,
  },
  paint: {
    label: '手绘',
    geometry: false, mesh: false, brushEdit: true, strokes: true, strokeOnly: true, weights: false,
    texture: false, rebox: true, rotate: true, scale: false, style: false, palette: true,
  },
  text: {
    label: '文字',
    geometry: false, mesh: false, brushEdit: false, strokes: false, strokeOnly: false, weights: false,
    texture: false, rebox: true, rotate: false, scale: false, style: false, palette: true,
  },
  media: {
    label: '图片',
    geometry: false, mesh: false, brushEdit: false, strokes: false, strokeOnly: false, weights: false,
    texture: false, rebox: true, rotate: false, scale: false, style: false, palette: false,
  },
} as const satisfies Record<Paint['type'], PartKindMeta>;

export type PartKind = keyof typeof PART_KIND_META;

/** 取一种画法的能力元数据；传 `{ type }` 即可。 */
export function partKindMetaOf(paint: Pick<Paint, 'type'>): PartKindMeta {
  return PART_KIND_META[paint.type];
}

/** 类型级能力底表（去掉 label）：运行时 `abilities(part, base)` 在此之上只看 path / points 等实例差异。 */
export function partAbilitiesBaseOf(paint: Pick<Paint, 'type'>): PartAbilities {
  const meta = PART_KIND_META[paint.type];
  return {
    geometry: meta.geometry, mesh: meta.mesh, brushEdit: meta.brushEdit, strokes: meta.strokes,
    strokeOnly: meta.strokeOnly, weights: meta.weights, texture: meta.texture, rebox: meta.rebox,
    rotate: meta.rotate, scale: meta.scale, style: meta.style, palette: meta.palette,
  };
}