// 手绘两支编辑（M2-01/02）：新建按笔迹包围盒造块，追加只改那一个部件的笔迹。
//
// 从 `fig-part.ts` 切出来只为压 400 行硬线；它仍走 `fig-strokes` 的同一套坐标口径。
import type { FigProto } from '../../contract/schema/fig.ts';
import type { PartEdit } from './fig-part.ts';
import { appendStrokes, makeStrokePart } from './fig-strokes.ts';
import type { Stroke } from './fig-strokes.ts';

export function strokeEditOf(
  proto: FigProto,
  edit: Extract<PartEdit, { k: 'strokeAdd' | 'strokeCreate' | 'strokeErase' | 'strokeEraseAll' | 'strokeCutAll' }>,
): FigProto {
  if (edit.k === 'strokeCreate') {
    const extra = {
      ...(edit.name === undefined ? {} : { name: edit.name }),
      ...(edit.layer === undefined ? {} : { layer: edit.layer }),
      ...(edit.bone === null ? {} : { bone: edit.bone }),
    };
    return { ...proto, parts: [...proto.parts, makeStrokePart(edit.id, edit.strokes, extra)] };
  }
  if (edit.k === 'strokeEraseAll') {
    // 一次拖动扫过多个实例：原子地逐件替换 / 删块，整批只占一次写盘和一步撤销。
    return edit.edits.reduce((out, item) => {
      const index = out.parts.findIndex((part) => part.id === item.part);
      if (index < 0) throw new Error(`原型里没有部件 "${item.part}"`);
      return eraseOf(out, index, item.strokes);
    }, proto);
  }
  if (edit.k === 'strokeCutAll') {
    // 精细橡皮：给扫过的每个部件按顺序追加擦除笔（掩码），可多次叠加挖任意形状的洞。
    return edit.edits.reduce((out, item) => {
      if (item.cuts.length === 0) return out;
      const index = out.parts.findIndex((part) => part.id === item.part);
      if (index < 0) throw new Error(`原型里没有部件 "${item.part}"`);
      return {
        ...out,
        parts: out.parts.map((part, i) => (i === index ? appendStrokes(part, item.cuts) : part)),
      };
    }, proto);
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
  if (!strokes.some((stroke) => stroke.erase !== true)) {
    if (paint.type === 'paint') return { ...proto, parts: proto.parts.filter((_, i) => i !== at) };
    const { strokes: _drop, ...rest } = paint;
    return { ...proto, parts: proto.parts.map((item, i) => (i === at ? { ...item, paint: rest } : item)) };
  }
  const next = paint.type === 'paint'
    ? { ...part, ...makeStrokePart(part.id, strokes, { name: part.name, layer: part.layer, bone: part.bone }) }
    : { ...part, paint: { ...paint, strokes: [...strokes] } };
  return { ...proto, parts: proto.parts.map((item, i) => (i === at ? next : item)) };
}
