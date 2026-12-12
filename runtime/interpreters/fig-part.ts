// B8e · 部件的"形"：量盒子、改盒子/圆角（从 fig.ts 切出来的一块）
//
// 为什么单独成文件：它是对象态在绘画台上唯一能改的东西（draw 的 `shape` 属性面板：x/y/w/h、
// radius），与"骨链怎么解算"（fig-frames.ts）、"整张 fig 怎么画"（fig.ts）本来就能分开读。
// 仍在 `runtime/interpreters/` 下，`check-layers` 认这个前缀；切文件不等于多一层。
import type { Box } from '../../contract/types.ts';
import type { FigProto, Part } from '../../contract/schema/fig.ts';
import { cornersOf, frameOfPart, framesOf } from './fig-frames.ts';
import type { Pose } from './fig-frames.ts';
import round4 from '../round.ts';

/** 每个部件的世界 AABB（骨链变换 + 部件自转后的外接盒）。 */
export function partBoxesOf(
  proto: FigProto,
  pose: Pose,
): readonly { readonly id: string; readonly box: Box }[] {
  const unit = proto.unit ?? 1;
  const frames = framesOf(proto, pose);
  return proto.parts.map((part) => {
    const frame = frameOfPart(frames, part);
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const [px, py] of cornersOf(part, frame, unit)) {
      x0 = Math.min(x0, px);
      y0 = Math.min(y0, py);
      x1 = Math.max(x1, px);
      y1 = Math.max(y1, py);
    }
    return { id: part.id, box: { x: round4(x0), y: round4(y0), w: round4(x1 - x0), h: round4(y1 - y0) } };
  });
}

/** 部件"形"的两类编辑：矩形盒、圆角。都只改 `Part`，不碰骨（draw 的 shape 面板同此）。 */
export type PartEdit =
  | { readonly k: 'box'; readonly part: string; readonly box: Box }
  | { readonly k: 'radius'; readonly part: string; readonly radius: number };

export function editPartOf(proto: FigProto, edit: PartEdit): FigProto {
  const index = proto.parts.findIndex((part) => part.id === edit.part);
  if (index < 0) throw new Error(`原型里没有部件 "${edit.part}"`);
  const target = proto.parts[index]!;
  if (edit.k === 'box') {
    if (!(edit.box.w > 0) || !(edit.box.h > 0)) {
      throw new Error(`部件盒必须宽高为正，收到 ${edit.box.w}×${edit.box.h}`);
    }
    const parts = proto.parts.map((part, i) => (i === index ? { ...part, box: edit.box } : part));
    return { ...proto, parts };
  }
  if (!Number.isFinite(edit.radius) || edit.radius < 0) {
    throw new Error(`圆角必须是有限非负数，收到 ${edit.radius}`);
  }
  if (target.paint.type !== 'shape' || target.paint.path !== undefined) {
    throw new Error(`部件 "${edit.part}" 不是"矩形 + 圆角"的画法：圆角只对它有意义`);
  }
  const parts = proto.parts.map((part, i) =>
    i === index ? { ...part, paint: { ...part.paint, radius: edit.radius } } : part,
  );
  return { ...proto, parts };
}
