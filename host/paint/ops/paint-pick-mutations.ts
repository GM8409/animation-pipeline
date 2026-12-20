// 绘画台编辑态的点/边/面选择集纯运算（从 paint-mutations.ts 拆出，保持导出面不变）。
import type { Prototype } from '../../../contract/schema/prototype.ts';
import { partPointsOf } from '../../../runtime/interpreters/part-kind.ts';

type Found = { readonly proto: Prototype; readonly path: string } | null;

/** 一块部件当前的点数——面内加点会追加到末尾，新索引就是旧点数。 */
export function pointCountOf(found: Found, part: string): number {
  if (found === null || found.proto.engine !== 'fig') return 0;
  const target = found.proto.parts.find((item) => item.id === part);
  return target === undefined ? 0 : (partPointsOf(target)?.length ?? 0);
}

/** 边多选：普通点选替换，Shift 加减；空白清空。 */
export function nextEdges(
  prev: readonly (readonly [number, number])[],
  edge: readonly [number, number] | null,
  additive: boolean,
): readonly (readonly [number, number])[] {
  if (edge === null) return [];
  if (!additive) return [edge];
  const [a, b] = edge;
  const hit = prev.findIndex(([x, y]) => (x === a && y === b) || (x === b && y === a));
  if (hit < 0) return [...prev, edge];
  return prev.filter((_, i) => i !== hit);
}

/** 面多选：普通点选替换，Shift 加减；空白清空（draw 的 `pickFaces(additive)` 同口径）。 */
export function nextFaces(prev: readonly number[], face: number | null, additive: boolean): readonly number[] {
  if (face === null) return additive ? prev : [];
  if (!additive) return [face];
  return prev.includes(face) ? prev.filter((f) => f !== face) : [...prev, face];
}

/** 框选批量并入边：与单点 Shift 不同，重复命中的已选边保持选中（draw applyBoxSelect 同口径）。 */
export function unionEdges(
  prev: readonly (readonly [number, number])[],
  next: readonly (readonly [number, number])[],
): readonly (readonly [number, number])[] {
  const out = [...prev];
  for (const [a, b] of next) {
    if (!out.some(([x, y]) => (x === a && y === b) || (x === b && y === a))) out.push([a, b]);
  }
  return out;
}

/** 框选批量并入面：重复命中的已选面保持选中。 */
export function unionFaces(prev: readonly number[], next: readonly number[]): readonly number[] {
  return [...new Set([...prev, ...next])];
}