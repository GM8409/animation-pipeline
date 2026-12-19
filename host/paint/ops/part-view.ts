// 部件在图层行里的展示取数（色块 / 类型短词）：按画法穷尽 switch，新增 Paint 成员时编译报错。
// 状态与能力判断走契约 `PART_KIND_META`；这里只管“长什么样、写什么字”。
import type { Part } from '../../../contract/fig-types.ts';
import { PART_KIND_META } from '../../../contract/schema/part-kinds.ts';

type Paint = Part['paint'];

const DEFAULT_SWATCH = '#5b7fae';

/** 图层行色块：手绘取第一笔颜色，几何 / 文字取填色或描边，图片用默认色。 */
export function partSwatchOf(paint: Paint | undefined): string {
  if (paint === undefined) return DEFAULT_SWATCH;
  switch (paint.type) {
    case 'paint':
      return paint.strokes[0]?.color ?? DEFAULT_SWATCH;
    case 'shape':
      return paint.fill ?? paint.stroke ?? DEFAULT_SWATCH;
    case 'text':
      return paint.fill ?? DEFAULT_SWATCH;
    case 'media':
      return DEFAULT_SWATCH;
    default: {
      const never: never = paint;
      return never;
    }
  }
}

/** 图层行类型短词：手绘报笔数，几何报点 / 面数或盒形状，文字 / 图片取契约短名。 */
export function partSummaryOf(paint: Paint | undefined): string {
  if (paint === undefined) return PART_KIND_META.shape.label;
  switch (paint.type) {
    case 'paint':
      return `${paint.strokes.length} 笔`;
    case 'shape':
      if (paint.points !== undefined) return paint.faces !== undefined ? `${paint.faces.length} 面` : `${paint.points.length} 点`;
      return paint.radius !== undefined ? '圆角' : '矩形';
    case 'text':
      return PART_KIND_META.text.label;
    case 'media':
      return PART_KIND_META.media.label;
    default: {
      const never: never = paint;
      return never;
    }
  }
}