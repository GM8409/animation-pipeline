// 部件类型（paint.type）的契约元数据：只放“这种部件天然有什么能力”，不放任何运行时状态。
//
// 登记表按 `Paint['type']` 映射类型穷尽：以后给 Paint 加一种画法，这里漏写会直接编译报错，
// 不会再出现“新增类型后到处搜 `type === 'shape'`”的漏网判断。
// host 的按钮策略、坞显隐、画笔命中都必须从这里的能力位派生，不再自行拼 `type === ...`。
import type { Paint } from './fig.ts';

export interface PartKindMeta {
  /** 可读短名（图层行 / 提示文案用）。 */
  readonly label: string;
  /** 有点 / 线 / 面拓扑，可进几何编辑（点 / 边 / 面）与引力场。 */
  readonly geometry: boolean;
  /** 编辑态选中它可继续手绘（几何挂笔 / 手绘实例追加）。 */
  readonly brushEdit: boolean;
  /** 能承载手绘笔迹（追加 / 擦除）。 */
  readonly strokes: boolean;
  /** 能绑骨并做逐点权重（归点笔刷）。 */
  readonly weights: boolean;
  /** 能贴静息纹理（参考图抠纹理）。 */
  readonly texture: boolean;
}

export const PART_KIND_META = {
  shape: { label: '图形', geometry: true, brushEdit: true, strokes: true, weights: true, texture: true },
  paint: { label: '手绘', geometry: false, brushEdit: true, strokes: true, weights: false, texture: false },
  text: { label: '文字', geometry: false, brushEdit: false, strokes: false, weights: false, texture: false },
  media: { label: '图片', geometry: false, brushEdit: false, strokes: false, weights: false, texture: false },
} as const satisfies Record<Paint['type'], PartKindMeta>;

export type PartKind = keyof typeof PART_KIND_META;

/** 取一种画法的能力元数据；传 `{ type }` 即可。 */
export function partKindMetaOf(paint: Pick<Paint, 'type'>): PartKindMeta {
  return PART_KIND_META[paint.type];
}