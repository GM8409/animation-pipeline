// 一次性坐标迁移：2026-12-18 绑定脱钩（旧：几何存主骨静息局部 → 新：几何存静息原型空间）
//
// 旧渲染：世界 = F( R(part.rot, c) · p )，F 是主骨静息帧（含 frame.x/y 与 frame.ang，按 unit 缩放）。
// 取 t = F(c) − c、rot' = rot + frame.ang，把全部原始坐标平移 t：
//   新渲染 = F(c) + R(rot+ang)(p + t − F(c)) = F(c) + R(ang)R(rot)(p − c) = 旧渲染
// 所以所有部件类型都可以用同一件事：纯平移 raw 坐标 + 把骨静息角折进 `part.rot`。
// 平移后 box 仍轴对齐，点集的 AABB 关系也原样保留。
import type { FigProto, Part } from '../../contract/schema/fig.ts';
import { DEG, framesOf, pivotOf } from './fig-frames.ts';
import { partKindOf } from './part-kind.ts';
import { round6 } from '../round.ts';

export { translatePathD } from './fig-path.ts';

/** 把一条旧模型的已绑定部件 bake 到静息原型空间；未绑定或已平移为 0 的部件原样返回。 */
function bakePart(part: Part, frame: { readonly x: number; readonly y: number; readonly ang: number }, unit: number): Part {
  if (part.bone === undefined) return part;
  const [cx, cy] = pivotOf(part);
  const ang = frame.ang * DEG;
  const cos = Math.cos(ang);
  const sin = Math.sin(ang);
  const fx = frame.x / unit;
  const fy = frame.y / unit;
  const tx = round6(fx + cx * cos - cy * sin - cx);
  const ty = round6(fy + cx * sin + cy * cos - cy);
  const rot = round6((part.rot ?? 0) + frame.ang);
  if (tx === 0 && ty === 0 && rot === (part.rot ?? 0)) return part;

  let next: Part = { ...part };
  if (part.pivot !== undefined) next.pivot = [round6(part.pivot[0] + tx), round6(part.pivot[1] + ty)] as [number, number];
  if (rot === 0) delete next.rot;
  else next.rot = rot;

  const baked = partKindOf(part.paint).bake(part, tx, ty);
  next.box = baked.box;
  next.paint = baked.paint;
  return next;
}

/** 把一份旧 proto 的已绑定部件一次性 bake 到静息原型空间，并写入 `coords:'world'`。幂等。 */
export function bakeFigRestWorld(proto: FigProto): FigProto {
  if (proto.coords === 'world') return proto;
  const unit = proto.unit ?? 1;
  const rest = framesOf(proto, undefined);
  let changed = false;
  const parts = proto.parts.map((part) => {
    if (part.bone === undefined) return part;
    const frame = rest.get(part.bone);
    if (frame === undefined) throw new Error(`部件 "${part.id}" 挂的骨 "${part.bone}" 不存在`);
    const baked = bakePart(part, frame, unit);
    if (baked !== part) changed = true;
    return baked;
  });
  // 即使所有骨帧都在原点，也写标记，避免下一次迁移重复判断。
  if (!changed && proto.coords === 'world') return proto;
  return { ...proto, coords: 'world', parts };
}