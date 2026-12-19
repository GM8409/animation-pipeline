// 画法编辑（B8 实例属性坞的 填色 / 描边 / 线宽 / 平滑）与整实例透明度（M3-07）。
// 从 `fig-part.ts` 切出来压 400 行硬线；只被 `editPartOf` 的 `style` / `partAlpha` 分支调用。
import type { FigProto } from '../../contract/schema/fig.ts';
import type { PartEdit } from './fig-part.ts';
import { partKindOf } from './part-kind.ts';

/** 画法的四项：填色 / 描边 / 线宽 / 平滑；`null` 删键。校验与写回由该画法的 part-kind 处理项负责。 */
export function styleOf(proto: FigProto, edit: Extract<PartEdit, { k: 'style' }>): FigProto {
  const index = proto.parts.findIndex((part) => part.id === edit.part);
  if (index < 0) throw new Error(`原型里没有部件 "${edit.part}"`);
  const target = proto.parts[index]!;
  const apply = partKindOf(target.paint).style;
  if (apply === null) throw new Error(`部件 "${edit.part}" 不是图形画法：填色 / 描边只对图形有意义`);
  const paint = apply(target.paint, edit, edit.part);
  const parts = proto.parts.map((part, i) => (i === index ? { ...part, paint } : part));
  return { ...proto, parts };
}

/** 素材页整实例透明度（M3-07，draw `shapeAlpha`）：0–1 夹取；`null` / 1 = 删键回默认。 */
export function partAlphaOf(proto: FigProto, edit: Extract<PartEdit, { k: 'partAlpha' }>): FigProto {
  const index = proto.parts.findIndex((part) => part.id === edit.part);
  if (index < 0) throw new Error(`原型里没有部件 "${edit.part}"`);
  if (edit.alpha !== null && (!Number.isFinite(edit.alpha) || edit.alpha < 0 || edit.alpha > 1)) {
    throw new Error(`组件透明度必须在 0–1，收到 ${edit.alpha}`);
  }
  const parts = proto.parts.map((part, i) => {
    if (i !== index) return part;
    if (edit.alpha === null || edit.alpha === 1) {
      const next = { ...part };
      delete next.alpha;
      return next;
    }
    return { ...part, alpha: edit.alpha };
  });
  return { ...proto, parts };
}