// 面环 / 洞环 / wire 的共用查询（从 `fig-topo.ts` 抽出来）：
// 无向边 key、一个面的全部环、一组环的全部边、一组面用到的边集合。
// 只做索引换算，不做拓扑改动；`fig-topo` / `fig-face-delete` 都从这里取。
export type Ring = readonly number[];
export type Face = { readonly loop: number[]; readonly holes?: number[][] };
export type Edge = [number, number];

export const keyOf = (a: number, b: number): string => (a < b ? `${a},${b}` : `${b},${a}`);

export function ringsOfFace(face: Face): Ring[] {
  return [face.loop, ...(face.holes ?? [])];
}

export function addEdgesOfRings(rings: readonly Ring[], out: Edge[]): void {
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) out.push([ring[i]!, ring[(i + 1) % ring.length]!]);
  }
}

/** 这组面占用的边（key 集合）：公共边只算一次。 */
export function edgesOfFaces(faces: readonly Face[]): Set<string> {
  const out = new Set<string>();
  for (const face of faces) {
    for (const ring of ringsOfFace(face)) {
      for (let i = 0; i < ring.length; i++) out.add(keyOf(ring[i]!, ring[(i + 1) % ring.length]!));
    }
  }
  return out;
}
