// 手绘两支编辑（M2-01/02）：新建按笔迹包围盒造块，追加只改那一个部件的笔迹。
//
// 从 `fig-part.ts` 切出来只为压 400 行硬线；它仍走 `fig-strokes` 的同一套坐标口径。
import type { FigProto } from '../../contract/schema/fig.ts';
import type { PartEdit } from './fig-part.ts';
import { appendStrokes, makeStrokePart } from './fig-strokes.ts';

export function strokeEditOf(proto: FigProto, edit: Extract<PartEdit, { k: 'strokeAdd' | 'strokeCreate' }>): FigProto {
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
  return { ...proto, parts: proto.parts.map((part, i) => (i === at ? appendStrokes(part, edit.strokes) : part)) };
}
