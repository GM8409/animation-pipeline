// 新建部件（draw 的"拖出矩形 → 落一个 shape"）：只产出一块部件，不碰骨 / 拓扑。
// 从 `fig-part.ts` 切出来压 400 行硬线。
import type { Box } from '../../contract/types.ts';
import type { FigProto, Part } from '../../contract/schema/fig.ts';
import { normalizedLayersOf } from './layers.ts';
import type { ShapeTextureOf } from './fig-texture.ts';

/** 新建部件：点集缺省是盒四角、面缺省是整圈；显式给 wires 时不默认成面。 */
export function addPartOf(
  proto: FigProto,
  edit: {
    readonly id: string;
    readonly box: Box;
    readonly bone: string | null;
    readonly layer?: string;
    readonly points?: readonly (readonly [number, number])[];
    readonly faces?: readonly { readonly loop: readonly number[] }[];
    readonly wires?: readonly (readonly [number, number])[];
    readonly name?: string;
    readonly fill?: string | null;
    readonly stroke?: string | null;
    readonly tension?: number;
    readonly rot?: number;
    readonly pivot?: readonly [number, number];
    readonly texture?: ShapeTextureOf;
  },
): FigProto {
  if (!(edit.box.w > 0) || !(edit.box.h > 0)) {
    throw new Error(`新部件盒必须宽高为正，收到 ${edit.box.w}×${edit.box.h}`);
  }
  if (edit.points !== undefined && edit.points.length < 2) {
    throw new Error(`新部件至少要 2 个点，收到 ${edit.points.length}`);
  }
  if (proto.parts.some((part) => part.id === edit.id)) {
    throw new Error(`部件 id "${edit.id}" 已经存在`);
  }
  if (edit.bone !== null && !proto.bones.some((bone) => bone.id === edit.bone)) {
    throw new Error(`原型里没有骨 "${edit.bone}"`);
  }
  const { x, y, w, h } = edit.box;
  const points: [number, number][] = edit.points === undefined
    ? [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]
    : edit.points.map(([px, py]) => [px, py]);
  const faces: { loop: number[] }[] | undefined = edit.faces === undefined
    ? (edit.wires === undefined ? [{ loop: points.map((_, i) => i) }] : undefined)
    : edit.faces.map((face) => ({ loop: [...face.loop] }));
  const wires: [number, number][] | undefined = edit.wires === undefined
    ? undefined
    : edit.wires.map(([a, b]) => [a, b]);
  const seed = normalizedLayersOf(proto);
  const layerId = edit.layer ?? seed.layers[0]!.id;
  if (!seed.layers.some((layer) => layer.id === layerId)) {
    throw new Error(`原型里没有图层 "${layerId}"`);
  }
  const part: Part = {
    id: edit.id,
    layer: layerId,
    name: edit.name ?? `矩形 ${proto.parts.length + 1}`,
    ...(edit.bone === null ? {} : { bone: edit.bone }),
    box: edit.box,
    ...(edit.rot === undefined ? {} : { rot: edit.rot }),
    ...(edit.pivot === undefined ? {} : { pivot: [edit.pivot[0], edit.pivot[1]] }),
    paint: {
      type: 'shape',
      points,
      ...(faces === undefined ? {} : { faces }),
      ...(wires === undefined ? {} : { wires }),
      ...(edit.tension === undefined ? {} : { tension: edit.tension }),
      ...(edit.texture === undefined ? {} : { texture: edit.texture }),
      ...(edit.fill === null ? {} : { fill: edit.fill === undefined ? '#e8e8ef' : edit.fill }),
      ...(edit.stroke === null ? {} : { stroke: edit.stroke ?? '#1c2431' }),
      lineWidth: 1,
    },
  };
  return { ...proto, layers: seed.layers, parts: [...seed.parts, part] };
}
