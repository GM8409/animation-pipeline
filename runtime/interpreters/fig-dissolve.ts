// 融并边（draw `meshDissolveEdges`）：把一条边"化掉"但保留它两端的点，
// 两侧面沿这条边合成一个面；边界边 / 独立线按删边处理；洞环边只解除洞标记。
//
// 与 draw 的差别：这里**全有或全无**——任何一条边不合法就整体抛理由，
// 不做"融并 3 条、跳过 2 条"的部分成功（一次编辑要么落盘要么不动，状态栏才说得清）。
import type { Part } from '../../contract/schema/fig.ts';
import { deleteEdges } from './fig-topo.ts';

type ShapePaint = Extract<Part['paint'], { type: 'shape' }>;
type Face = { readonly loop: number[]; readonly holes?: number[][] };
type Edge = [number, number];

const keyOf = (a: number, b: number): string => (a < b ? `${a},${b}` : `${b},${a}`);

const ringHasEdge = (ring: readonly number[], a: number, b: number): boolean => {
  for (let i = 0; i < ring.length; i++) {
    const x = ring[i]!;
    const y = ring[(i + 1) % ring.length]!;
    if ((x === a && y === b) || (x === b && y === a)) return true;
  }
  return false;
};

/** 沿环从 a 走到 b（避开 a-b 这条边）的那段弧，含两端点。 */
function arcWithoutEdge(ring: readonly number[], a: number, b: number): number[] | null {
  const n = ring.length;
  if (n < 3) return null;
  const ia = ring.indexOf(a);
  const ib = ring.indexOf(b);
  if (ia < 0 || ib < 0 || ia === ib) return null;
  const fwd = (ia + 1) % n === ib;
  const bwd = (ib + 1) % n === ia;
  if (!fwd && !bwd) return null;
  const out = [a];
  let cur = ia;
  const step = fwd ? -1 : 1;
  for (;;) {
    cur = (cur + step + n) % n;
    out.push(ring[cur]!);
    if (cur === ib) break;
  }
  return out;
}

const loopIsSimple = (loop: readonly number[]): boolean => loop.length >= 3 && new Set(loop).size === loop.length;

/** 两侧面环沿公共边并成一个环；两边都躲不开就返回 null。 */
function mergeLoopsAlongEdge(loopA: readonly number[], loopB: readonly number[], a: number, b: number): number[] | null {
  const arcA = arcWithoutEdge(loopA, a, b);
  const arcB = arcWithoutEdge(loopB, b, a);
  if (arcA === null || arcB === null) return null;
  return [...arcA, ...arcB.slice(1, -1)];
}

const inSomeRing = (faces: readonly Face[], a: number, b: number): boolean =>
  faces.some((face) => ringHasEdge(face.loop, a, b) || (face.holes ?? []).some((hole) => ringHasEdge(hole, a, b)));

/** 融并结果：改完的 paint + 各类计数（状态栏用）。 */
export type DissolveResult = { readonly paint: ShapePaint; readonly merged: number; readonly removed: number; readonly holes: number };

export function dissolveEdges(paint: ShapePaint, edges: readonly (readonly [number, number])[]): DissolveResult {
  if ((paint.points ?? []).length === 0) throw new Error('没有最终点集：先把紧凑矩形展开成 points');
  if (edges.length === 0) throw new Error('先选中要融并的边');
  const uniq = new Map<string, Edge>();
  for (const [a, b] of edges) {
    if (a === b) throw new Error(`边 (${a},${b}) 两端相同，融并不了`);
    uniq.set(keyOf(a, b), [a, b]);
  }
  let out = paint;
  let merged = 0;
  let removed = 0;
  let holes = 0;
  for (const [a, b] of uniq.values()) {
    const faces = out.faces ?? [];
    const owners: number[] = [];
    const holeOwners: number[] = [];
    faces.forEach((face, index) => {
      if (ringHasEdge(face.loop, a, b)) owners.push(index);
      if ((face.holes ?? []).some((hole) => ringHasEdge(hole, a, b))) holeOwners.push(index);
    });
    const total = owners.length + holeOwners.length;
    if (total > 2) throw new Error(`边 ${a}-${b} 被 ${total} 个环共用，无法判断融并方向`);
    if (owners.length > 0 && holeOwners.length > 0) throw new Error(`边 ${a}-${b} 同时属于洞环和面环，先拆分再融并`);
    if (owners.length === 2 && holeOwners.length === 0) {
      const loopA = faces[owners[0]!]!.loop;
      const loopB = faces[owners[1]!]!.loop;
      const loop = mergeLoopsAlongEdge(loopA, loopB, a, b);
      if (loop === null || !loopIsSimple(loop)) throw new Error(`边 ${a}-${b} 两侧面还有共用点，融并后环会自交`);
      const holesOf = [...(faces[owners[0]!]!.holes ?? []), ...(faces[owners[1]!]!.holes ?? [])];
      const mergedFace: Face = { loop, ...(holesOf.length > 0 ? { holes: holesOf } : {}) };
      const nextFaces: Face[] = [];
      faces.forEach((face, index) => {
        if (index === owners[1]) return;
        nextFaces.push(index === owners[0] ? mergedFace : face);
      });
      out = dropWire({ ...out, faces: nextFaces }, a, b);
      merged += 1;
      continue;
    }
    if (holeOwners.length === 1 && owners.length === 0) {
      const target = faces[holeOwners[0]!]!;
      const broken = (target.holes ?? []).filter((hole) => ringHasEdge(hole, a, b));
      const rest = (target.holes ?? []).filter((hole) => !broken.includes(hole));
      let next: ShapePaint = {
        ...out,
        faces: faces.map((face, index) => (index === holeOwners[0] ? { loop: target.loop, ...(rest.length > 0 ? { holes: rest } : {}) } : face)),
      };
      for (const hole of broken) {
        for (let i = 0; i < hole.length; i++) {
          const p = hole[i]!;
          const q = hole[(i + 1) % hole.length]!;
          if (keyOf(p, q) !== keyOf(a, b)) next = ensureWire(next, p, q);
        }
      }
      out = dropWire(next, a, b);
      holes += 1;
      continue;
    }
    // 独立线：直接收掉；边界边（只被一个面环用）按删边
    if (owners.length === 0 && holeOwners.length === 0) {
      const wires = out.wires ?? [];
      if (wires.some(([x, y]) => keyOf(x, y) === keyOf(a, b))) {
        out = dropWire(out, a, b);
        removed += 1;
        continue;
      }
    }
    out = deleteEdges(out, [[a, b]]);
    removed += 1;
  }
  return { paint: out, merged, removed, holes };
}

function ensureWire(paint: ShapePaint, a: number, b: number): ShapePaint {
  if (inSomeRing(paint.faces ?? [], a, b)) return paint;
  const wires = paint.wires ?? [];
  if (wires.some(([x, y]) => keyOf(x, y) === keyOf(a, b))) return paint;
  return { ...paint, wires: [...wires, [a, b]] };
}

function dropWire(paint: ShapePaint, a: number, b: number): ShapePaint {
  const wires = paint.wires ?? [];
  const rest = wires.filter(([x, y]) => keyOf(x, y) !== keyOf(a, b));
  if (rest.length === wires.length) return paint;
  const { wires: _dropped, ...base } = paint;
  return rest.length > 0 ? { ...base, wires: rest } : base;
}
