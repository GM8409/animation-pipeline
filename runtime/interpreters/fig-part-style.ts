// 画法编辑（B8 实例属性坞的 填色 / 描边 / 线宽 / 平滑）与整实例透明度（M3-07）。
// 从 `fig-part.ts` 切出来压 400 行硬线；只被 `editPartOf` 的 `style` / `partAlpha` 分支调用。
import type { FigProto } from '../../contract/schema/fig.ts';
import type { PartEdit } from './fig-part.ts';

type ShapePaint = Extract<FigProto['parts'][number]['paint'], { type: 'shape' }>;

/** 画法的四项：填色 / 描边 / 线宽 / 平滑；`null` 删键。只对 shape 成立（text/path 各有自己的字段）。 */
export function styleOf(proto: FigProto, edit: Extract<PartEdit, { k: 'style' }>): FigProto {
  const index = proto.parts.findIndex((part) => part.id === edit.part);
  if (index < 0) throw new Error(`原型里没有部件 "${edit.part}"`);
  const target = proto.parts[index]!;
  if (target.paint.type !== 'shape') throw new Error(`部件 "${edit.part}" 不是图形画法：填色 / 描边只对图形有意义`);
  const paint: ShapePaint = { ...target.paint };
  const color = (key: 'fill' | 'stroke', value: string | null | undefined): void => {
    if (value === undefined) return;
    if (value === null) {
      delete paint[key];
      return;
    }
    if (value.trim() === '') throw new Error(`${key} 不能为空串；清空请传 null`);
    paint[key] = value;
  };
  color('fill', edit.fill);
  color('stroke', edit.stroke);
  if (edit.lineWidth !== undefined) {
    if (edit.lineWidth === null) delete paint.lineWidth;
    else if (!Number.isFinite(edit.lineWidth) || edit.lineWidth < 0) throw new Error(`线宽必须有限非负，收到 ${edit.lineWidth}`);
    else paint.lineWidth = edit.lineWidth;
  }
  if (edit.tension !== undefined) {
    if (edit.tension === null) delete paint.tension;
    else if (!Number.isFinite(edit.tension) || edit.tension < 0 || edit.tension > 1.6) {
      throw new Error(`平滑强度必须在 0–1.6，收到 ${edit.tension}`);
    } else paint.tension = edit.tension;
  }
  if (edit.texture !== undefined) {
    if (edit.texture === null) delete paint.texture;
    else {
      if (edit.texture.rect.w <= 0 || edit.texture.rect.h <= 0) throw new Error('纹理贴图矩形宽高必须为正');
      paint.texture = edit.texture;
    }
  }
  if (paint.tension !== undefined && paint.points === undefined) {
    throw new Error(`部件 "${edit.part}" 没有显式点集：平滑只对点集成立`);
  }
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
