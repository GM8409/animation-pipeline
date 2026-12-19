// 部件刚性自转（B8m）：从 `fig-part.ts` 切出来只为压 400 行硬线。
// 仍在 `runtime/interpreters/` 下；调用方只有 `fig-part.ts` 的 `rotate` / `rotateAll` 两个分支。
import type { FigProto, Part } from '../../contract/schema/fig.ts';
import { pivotOf } from './fig-frames.ts';
import { meshBoxOf } from './fig-shape.ts';
import { remapTextureRect } from './fig-texture.ts';
import round4 from '../round.ts';

/** 角度归一到 (-180, 180]（draw 的 `normDeg`；整圈视为 0）。 */
function normDeg(deg: number): number {
  const wrapped = (((deg + 180) % 360) + 360) % 360 - 180;
  return wrapped === -180 ? 180 : wrapped;
}

/**
 * 绕局部点刚性自转一块部件：平移原始几何 → 搬支点 → 累加 `rot`。
 *
 * 三件事必须一起做：支点搬到 `P1` 而不平移原始几何，等于换了旋转中心，
 * 本来在 `origin` 那一侧的形状会绕到错误的位置去。公式与 draw 的
 * `applySimilarityToInstance`（`transform.js` 41–71）逐字对应：
 * `raw' = raw + (P1 - P0)`、`rot' = rot + deg`、`pivot' = P1`。
 */
export function rotatePartOf(
  proto: FigProto,
  partId: string,
  deg: number,
  origin: readonly [number, number],
): FigProto {
  const index = proto.parts.findIndex((part) => part.id === partId);
  if (index < 0) throw new Error(`原型里没有部件 "${partId}"`);
  if (!Number.isFinite(deg)) throw new Error(`旋转角必须是有限数，收到 ${deg}`);
  if (!Number.isFinite(origin[0]) || !Number.isFinite(origin[1])) {
    throw new Error(`旋转中心必须是有限点，收到 ${origin[0]},${origin[1]}`);
  }
  const angle = round4(normDeg(deg));
  if (angle === 0) return proto;
  const part = proto.parts[index]!;
  if (part.paint.type !== 'shape' && part.paint.type !== 'paint') {
    throw new Error(`部件 "${partId}" 是 path / 文字 / 媒体画法：组旋转没有可平移的局部点集`);
  }
  if (part.paint.type === 'shape' && part.paint.path !== undefined) {
    throw new Error(`部件 "${partId}" 是 path 画法：组旋转没有可平移的局部点集`);
  }
  const [px, py] = pivotOf(part);
  const rad = (angle * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const ox = origin[0];
  const oy = origin[1];
  const nx = ox + (px - ox) * cos - (py - oy) * sin;
  const ny = oy + (px - ox) * sin + (py - oy) * cos;
  const dx = nx - px;
  const dy = ny - py;
  const rot = round4(normDeg((part.rot ?? 0) + angle));
  const points = part.paint.type === 'shape' ? part.paint.points : undefined;
  let paint = part.paint;
  let box = part.box;
  if (part.paint.type === 'paint') {
    // 手绘笔迹是盒局部坐标：搬盒就等于搬整片笔迹（draw 那边是直接平移 strokes，等价）。
    box = { ...part.box, x: round4(part.box.x + dx), y: round4(part.box.y + dy) };
  } else if (points === undefined) {
    box = { ...part.box, x: round4(part.box.x + dx), y: round4(part.box.y + dy) };
  } else {
    const moved = points.map(([x, y]): [number, number] => [round4(x + dx), round4(y + dy)]);
    const bounded = meshBoxOf(moved);
    box = { x: round4(bounded.x), y: round4(bounded.y), w: round4(bounded.w), h: round4(bounded.h) };
    paint = { ...part.paint, points: moved };
  }
  if (part.paint.type === 'shape' && part.paint.texture !== undefined) {
    const texture = remapTextureRect(part.paint.texture, part.box, box)!;
    paint = { ...paint, texture } as typeof part.paint;
  }
  const next: Part = { ...part, box, paint };
  if (rot === 0) {
    delete next.rot;
    delete next.pivot;
  } else {
    next.rot = rot;
    next.pivot = [round4(nx), round4(ny)];
  }
  return { ...proto, parts: proto.parts.map((item, i) => (i === index ? next : item)) };
}
