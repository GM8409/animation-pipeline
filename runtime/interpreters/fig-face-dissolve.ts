// 融并面（draw `doc/topo.js` 的 `meshDissolveFaces`）：把选中面之间的公共边化掉，
// 让这些面合成一个面（切面的逆操作）。
//
// 只化「选中面彼此共用」的内部边；与未选中面共用的边是区域边界，不动。
// 与 draw 的差别同「融并边」：这里全有或全无，任何一条内部边化不动就整体不动。
import type { Part } from '../../contract/schema/fig.ts';
import { dissolveEdges } from './fig-dissolve.ts';
import { keyOf, ringsOfFace } from './fig-ring.ts';
import type { Edge } from './fig-ring.ts';

type ShapePaint = Extract<Part['paint'], { type: 'shape' }>;

export type DissolveFacesResult = { readonly paint: ShapePaint; readonly merged: number };

/** 选中面内部共用的边（各出现 ≥2 次的那批），键给计数、值给一对端点。 */
function internalEdges(paint: ShapePaint, sel: readonly number[]): Map<string, Edge> {
  const faces = paint.faces ?? [];
  const count = new Map<string, number>();
  const edge = new Map<string, Edge>();
  for (const i of sel) {
    for (const ring of ringsOfFace(faces[i]!)) {
      for (let k = 0; k < ring.length; k++) {
        const a = ring[k]!;
        const b = ring[(k + 1) % ring.length]!;
        const key = keyOf(a, b);
        count.set(key, (count.get(key) ?? 0) + 1);
        edge.set(key, [a, b]);
      }
    }
  }
  const out = new Map<string, Edge>();
  for (const [key, n] of count) if (n >= 2) out.set(key, edge.get(key)!);
  return out;
}

/** 这条边当前被几个面环用（只看外环，洞环边不参与面与面的融并）。 */
function ownersOf(paint: ShapePaint, a: number, b: number): number {
  let n = 0;
  for (const face of paint.faces ?? []) {
    const ring = face.loop;
    for (let i = 0; i < ring.length; i++) {
      const x = ring[i]!;
      const y = ring[(i + 1) % ring.length]!;
      if ((x === a && y === b) || (x === b && y === a)) {
        n += 1;
        break;
      }
    }
  }
  return n;
}

export function dissolveFaces(paint: ShapePaint, indexes: readonly number[]): DissolveFacesResult {
  const faces = paint.faces ?? [];
  const sel = [...new Set(indexes.filter((i) => Number.isInteger(i) && i >= 0 && i < faces.length))];
  if (sel.length < 2) throw new Error('至少选中两个面才能融并');
  const inner = internalEdges(paint, sel);
  if (inner.size === 0) throw new Error('选中的面之间没有公共边，无法融并');

  let out = paint;
  let merged = 0;
  for (const [key, [a, b]] of inner) {
    // 逐条化：化掉一条之后公共边可能降级成"只剩一个面用"，那说明这些面之间有多条公共边，
    // 再化会把面退成线——直接整体拒绝，别让画面半塌。
    if (ownersOf(out, a, b) !== 2) throw new Error(`边 ${key} 两侧不都是面，融并后环会自交`);
    out = dissolveEdges(out, [[a, b]]).paint;
    merged += 1;
  }
  return { paint: out, merged };
}
