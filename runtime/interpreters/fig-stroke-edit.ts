// 手绘两支编辑（M2-01/02）：新建按笔迹包围盒造块，追加只改那一个部件的笔迹。
//
// 从 `fig-part.ts` 切出来只为压 400 行硬线；它仍走 `fig-strokes` 的同一套坐标口径。
import type { FigProto } from '../../contract/schema/fig.ts';
import type { PartEdit } from './fig-part.ts';
import { appendStrokes, makeStrokePart } from './fig-strokes.ts';
import type { Stroke } from './fig-strokes.ts';

export function strokeEditOf(proto: FigProto, edit: Extract<PartEdit, { k: 'strokeAdd' | 'strokeCreate' | 'strokeErase' }>): FigProto {
  if (edit.k === 'strokeCreate') {
    const extra = {
      ...(edit.name === undefined ? {} : { name: edit.name }),
      ...(edit.layer === undefined ? {} : { layer: edit.layer }),
      ...(edit.bone === null ? {} : { bone: edit.bone }),
    };
    return { ...proto, parts: [...proto.parts, makeStrokePart(edit.id, edit.strokes, extra)] };
  }
  const at = proto.parts.findIndex((part) => part.id === edit.part);
  if (at < 0) throw new Error(`原型里没有部件 "${edit.part}"`);
  if (edit.k === 'strokeErase') return eraseOf(proto, at, edit.strokes);
  return { ...proto, parts: proto.parts.map((part, i) => (i === at ? appendStrokes(part, edit.strokes) : part)) };
}

/** 擦除后的整表替换（M2-03）：手绘擦空就删块，几何擦空只丢 `strokes`。 */
function eraseOf(proto: FigProto, at: number, strokes: readonly Stroke[]): FigProto {
  const part = proto.parts[at]!;
  const paint = part.paint;
  if (paint.type !== 'paint' && paint.type !== 'shape') throw new Error(`部件 "${part.id}" 是 ${paint.type} 画法：没有手绘笔迹`);
  if (strokes.length === 0) {
    if (paint.type === 'paint') return { ...proto, parts: proto.parts.filter((_, i) => i !== at) };
    const { strokes: _drop, ...rest } = paint;
    return { ...proto, parts: proto.parts.map((item, i) => (i === at ? { ...item, paint: rest } : item)) };
  }
  const next = paint.type === 'paint' ? makeStrokePart(part.id, strokes, { name: part.name, layer: part.layer, bone: part.bone }) : { ...part, paint: { ...paint, strokes: [...strokes] } };
  return { ...proto, parts: proto.parts.map((item, i) => (i === at ? next : item)) };
}
