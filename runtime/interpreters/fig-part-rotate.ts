// 部件刚性自转（B8m）：从 `fig-part.ts` 切出来只为压 400 行硬线。
// 仍在 `runtime/interpreters/` 下；调用方只有 `fig-part.ts` 的 `rotate` / `rotateAll` 两个分支。
import type { FigProto, Part } from '../../contract/schema/fig.ts';
import { pivotOf } from './fig-frames.ts';
import { partKindOf } from './part-kind.ts';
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
  const moved = partKindOf(part.paint).rotate?.(part, { dx, dy }) ?? null;
  if (moved === null) {
    const hint = part.paint.type === 'shape'
      ? '是 path 画法：组旋转没有可平移的局部点集'
      : '是 path / 文字 / 媒体画法：组旋转没有可平移的局部点集';
    throw new Error(`部件 "${partId}" ${hint}`);
  }
  const next: Part = { ...part, box: moved.box, paint: moved.paint };
  if (rot === 0) {
    delete next.rot;
    delete next.pivot;
  } else {
    next.rot = rot;
    next.pivot = [round4(nx), round4(ny)];
  }
  return { ...proto, parts: proto.parts.map((item, i) => (i === index ? next : item)) };
}