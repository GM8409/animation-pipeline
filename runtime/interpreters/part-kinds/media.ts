// media 画法在运行时注册表里的处理项：预留字段，fig 解释器没有像素加载器，绘制明确拒绝。
import type { PartKindDef, PartOf, RuntimeAbilities } from './types.ts';
import { round6 } from '../../round.ts';

type MediaPart = PartOf<'media'>;

function abilities(_part: MediaPart): RuntimeAbilities {
  return {
    geometry: false,
    mesh: false,
    brushEdit: false,
    strokes: false,
    strokeOnly: false,
    weights: false,
    texture: false,
    rebox: true,
    rotate: false,
    scale: false,
    style: false,
    palette: false,
  };
}

export const mediaKind: PartKindDef<'media'> = {
  abilities,
  draw: (part) => {
    throw new Error(`部件 "${part.id}" 是 media 画法：B1 的 fig 解释器拿不到像素`);
  },
  palette: {
    hasToken: () => false,
    resolve: (paint) => paint,
  },
  strokes: null,
  rebox: (paint) => paint,
  rotate: null,
  scale: null,
  style: null,
  points: null,
  texture: null,
  bake: (part, dx, dy) => ({
    box: { ...part.box, x: round6(part.box.x + dx), y: round6(part.box.y + dy) },
    paint: part.paint.anchor === undefined
      ? part.paint
      : { ...part.paint, anchor: [round6(part.paint.anchor[0] + dx), round6(part.paint.anchor[1] + dy)] },
  }),
};