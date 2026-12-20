// 运行时 part-kind 注册表：每种画法（Paint['type']）登记自己的绘制 / 色板 / 笔迹 / 盒 / 旋转 / 缩放 / 样式处理。
//
// 映射对象按 `Paint['type']` 写全，新增画法漏登记会直接编译报错；各处只通过 `partKindOf(paint)`
// 取对应处理项，不再手写 `paint.type === 'shape'` 的 if/switch。
import type { Paint, Part } from '../../contract/schema/fig.ts';
import { partAbilitiesBaseOf } from '../../contract/schema/part-kinds.ts';
import type { PartKindDef, RuntimeAbilities } from './part-kinds/types.ts';
import type { ShapeTextureOf } from './fig-texture.ts';
import { shapeKind } from './part-kinds/shape.ts';
import { paintKind } from './part-kinds/paint.ts';
import { textKind } from './part-kinds/text.ts';
import { mediaKind } from './part-kinds/media.ts';

export const PART_KINDS: { readonly [T in Paint['type']]: PartKindDef<T> } = {
  shape: shapeKind,
  paint: paintKind,
  text: textKind,
  media: mediaKind,
};

type AnyKindDef = PartKindDef<Paint['type']>;

/** 按画法取运行时处理项（调用点是通用的 Part / Paint，具体窄化已在各处理项内部完成）。 */
export function partKindOf(paint: Paint): AnyKindDef {
  return PART_KINDS[paint.type] as unknown as AnyKindDef;
}

/** 按实例细化能力：类型级底表来自 contract PART_KIND_META，各画法只覆写 path / points 等实例差异。 */
export function partAbilitiesOf(part: Part): RuntimeAbilities {
  return partKindOf(part.paint).abilities(part, partAbilitiesBaseOf(part.paint));
}

/** 显式点集（部件坐标）；紧凑矩形 / path / 非几何画法返回 undefined。 */
export function partPointsOf(part: Part): readonly (readonly [number, number])[] | undefined {
  return partKindOf(part.paint).points?.(part);
}

/** 静息位图纹理；不支持纹理或 path 画法返回 undefined。 */
export function partTextureOf(part: Part): ShapeTextureOf | undefined {
  return partKindOf(part.paint).texture?.(part);
}