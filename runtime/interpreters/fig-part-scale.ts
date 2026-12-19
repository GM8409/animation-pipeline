// 部件等比缩放（组缩放）：从 `fig-part.ts` 切出来只为压 400 行硬线。
// 调用方只有 `fig-part.ts` 的 `scale` / `scaleAll` 两个分支；公式对齐 draw 的
// `applySimilarityToInstance`（transform.js 41–71）在 `scale` 时的行为：
// `raw' = C + k(raw - C)`、`pivot' = C + k(pivot - C)`、`rot` 不变。
import type { FigProto, Part } from '../../contract/schema/fig.ts';
import { pivotOf } from './fig-frames.ts';
import { partKindOf } from './part-kind.ts';
import round4 from '../round.ts';

/**
 * 绕局部点 `origin` 等比缩放一块部件。几何 / 盒 / 支点一起缩放，`rot` 原样保留——
 * 自转在原始点之外生效，等比缩放与旋转可交换；只缩盒不缩点会立刻"画在这里、框在那里"。
 */
export function scalePartOf(
  proto: FigProto,
  partId: string,
  factor: number,
  origin: readonly [number, number],
): FigProto {
  const index = proto.parts.findIndex((part) => part.id === partId);
  if (index < 0) throw new Error(`原型里没有部件 "${partId}"`);
  if (!Number.isFinite(factor) || factor <= 0) throw new Error(`缩放比必须是正的有限数，收到 ${factor}`);
  if (!Number.isFinite(origin[0]) || !Number.isFinite(origin[1])) {
    throw new Error(`缩放中心必须是有限点，收到 ${origin[0]},${origin[1]}`);
  }
  if (factor === 1) return proto;
  const part = proto.parts[index]!;
  const scaled = partKindOf(part.paint).scale?.(part, { factor, origin }) ?? null;
  if (scaled === null) {
    throw new Error(`部件 "${partId}" 是 path / 文字 / 媒体画法：组缩放还不知道该怎么缩它的内容`);
  }
  const [px, py] = pivotOf(part);
  const ox = origin[0];
  const oy = origin[1];
  const nx = round4(ox + (px - ox) * factor);
  const ny = round4(oy + (py - oy) * factor);
  const next: Part = { ...part, box: scaled.box, paint: scaled.paint };
  if (part.pivot !== undefined) next.pivot = [nx, ny];
  return { ...proto, parts: proto.parts.map((item, i) => (i === index ? next : item)) };
}