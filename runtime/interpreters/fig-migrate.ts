// 一次性坐标迁移：2026-12-18 绑定脱钩（旧：几何存主骨静息局部 → 新：几何存静息原型空间）
//
// 旧渲染：世界 = F( R(part.rot, c) · p )，F 是主骨静息帧（含 frame.x/y 与 frame.ang，按 unit 缩放）。
// 取 t = F(c) − c、rot' = rot + frame.ang，把全部原始坐标平移 t：
//   新渲染 = F(c) + R(rot+ang)(p + t − F(c)) = F(c) + R(ang)R(rot)(p − c) = 旧渲染
// 所以所有部件类型都可以用同一件事：纯平移 raw 坐标 + 把骨静息角折进 `part.rot`。
// 平移后 box 仍轴对齐，点集的 AABB 关系也原样保留。
import type { FigProto, Part } from '../../contract/schema/fig.ts';
import { DEG, framesOf, pivotOf } from './fig-frames.ts';
import { meshBoxOf } from './fig-shape.ts';

const round6 = (value: number): number => Math.round(value * 1e6) / 1e6;
const shift = (p: readonly [number, number], t: readonly [number, number]): [number, number] => [
  round6(p[0] + t[0]),
  round6(p[1] + t[1]),
];

/** 仅平移 SVG path 的绝对坐标；相对指令不受平移影响。 */
export function translatePathD(d: string, dx: number, dy: number): string {
  if ((dx === 0 && dy === 0) || d === '') return d;
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g);
  if (tokens === null) return d;
  const counts: Record<string, number> = { M: 2, L: 2, T: 2, C: 6, S: 4, Q: 4, A: 7, H: 1, V: 1, Z: 0 };
  const out: string[] = [];
  let i = 0;
  let cmd = '';
  const fmt = (value: number): string => String(round6(value));
  while (i < tokens.length) {
    const token = tokens[i]!;
    if (/^[a-zA-Z]$/.test(token)) {
      cmd = token;
      out.push(token);
      i += 1;
      if (cmd === 'Z' || cmd === 'z') continue;
    }
    const upper = cmd.toUpperCase();
    const n = counts[upper];
    if (n === undefined) return d;
    if (n === 0) continue;
    if (i + n > tokens.length) return d;
    const raw = tokens.slice(i, i + n);
    i += n;
    if (cmd !== upper) {
      // 相对坐标：平移不改变差值
      out.push(...raw);
      continue;
    }
    const nums = raw.map(Number);
    if (nums.some((value) => !Number.isFinite(value))) return d;
    if (upper === 'A') {
      out.push(fmt(nums[0]!), fmt(nums[1]!), fmt(nums[2]!), fmt(nums[3]!), fmt(nums[4]!), fmt(nums[5]! + dx), fmt(nums[6]! + dy));
    } else if (upper === 'H') {
      out.push(fmt(nums[0]! + dx));
    } else if (upper === 'V') {
      out.push(fmt(nums[0]! + dy));
    } else {
      for (let k = 0; k < n; k += 2) out.push(fmt(nums[k]! + dx), fmt(nums[k + 1]! + dy));
    }
  }
  return out.join(' ');
}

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

  const hasPoints = part.paint.type === 'shape' && part.paint.path === undefined && part.paint.points !== undefined;
  if (hasPoints) {
    const paint = part.paint as Extract<Part['paint'], { type: 'shape' }>;
    const points = paint.points!.map(([x, y]) => shift([x, y], [tx, ty]));
    const box = meshBoxOf(points);
    next.box = { x: round6(box.x), y: round6(box.y), w: round6(box.w), h: round6(box.h) };
    const strokes = paint.strokes?.map((stroke) => ({ ...stroke, points: stroke.points.map(([x, y]) => shift([x, y], [tx, ty])) }));
    next.paint = { ...paint, points, ...(strokes === undefined ? {} : { strokes }) };
    return next;
  }

  next.box = { ...part.box, x: round6(part.box.x + tx), y: round6(part.box.y + ty) };
  if (part.paint.type === 'paint') {
    // 手绘笔迹存盒局部（原点 0,0），盒平移即整体平移，笔迹坐标不动。
    return next;
  }
  if (part.paint.type === 'media') {
    if (part.paint.anchor !== undefined) {
      next.paint = { ...part.paint, anchor: [round6(part.paint.anchor[0] + tx), round6(part.paint.anchor[1] + ty)] };
    }
    return next;
  }
  if (part.paint.type === 'shape') {
    const paint = part.paint;
    const strokes = paint.strokes?.map((stroke) => ({ ...stroke, points: stroke.points.map(([x, y]) => shift([x, y], [tx, ty])) }));
    const path = paint.path === undefined ? undefined : translatePathD(paint.path, tx, ty);
    next.paint = {
      ...paint,
      ...(strokes === undefined ? {} : { strokes }),
      ...(path === undefined ? {} : { path }),
    };
    return next;
  }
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