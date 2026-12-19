// 三角化：把面轮廓（或已有网格的边界）直接落成真点线面。
//
// 结果不是旁路的 `paint.tri`：内部点追加进 `paint.points`，每个三角形是 `paint.faces`
// 里的一个真面 `{ loop: [a, b, c] }`，内部边由 `shapeEdges` 从面环自动得到。
// 再次调密度 / 重新三角化时，从当前多面网格的边界环（外边框 + 洞边）重建，不保留旧内部点；
// 密度只是三角化 dock 的即时参数，不写进几何数据。
import type { Part } from '../../contract/schema/fig.ts';
import round4 from '../round.ts';
import { meshBoxOf } from './fig-shape.ts';
import { refineTriangulate } from './fig-triangulate.ts';
import { boundaryLoopsOf, isMeshShape, ringGroupsOf } from './fig-mesh.ts';
import { partAbilitiesOf } from './part-kind.ts';

type ShapePaint = Extract<Part['paint'], { type: 'shape' }>;
type WtsRow = NonNullable<Part['wts']>[number];
type WtsWeight = NonNullable<WtsRow>[number];
type Point = readonly [number, number];
type Face = { readonly loop: number[]; readonly holes?: number[][] };

/** 参与三角化的基底：点表 + 面（外环 + 洞）+ 保留的 wire + 新点表下标对应的来源原始点下标。 */
interface TriBase {
  readonly points: [number, number][];
  readonly faces: Face[];
  readonly wires: [number, number][];
  readonly rawOrder: number[];
  readonly keptAll: boolean;
}

function cloneFaces(faces: readonly { readonly loop: readonly number[]; readonly holes?: readonly (readonly number[])[] }[]): Face[] {
  return faces.map((face) => ({
    loop: [...face.loop],
    ...(face.holes !== undefined && face.holes.length > 0 ? { holes: face.holes.map((hole) => [...hole]) } : {}),
  }));
}

/**
 * 取得三角化基底：
 *   · 还没成多面（单面 / 带洞大面 / 无线轮廓）→ 直接用原点和面，外环/洞原样交给算法；
 *   · 已经是多面网格（三角面或手动改过的网格）→ 只取边界环（外边框 + 洞边）并压缩成连续点表，
 *     上一次生成的内部点全部丢掉，再按新密度重建；洞边作为洞保留（挖掉的三角不会被填回去）。
 */
function baseSourceOf(paint: ShapePaint): TriBase {
  const points = paint.points;
  if (points === undefined) throw new Error('三角网需要显式点集：先展开 points');
  if (points.length < 3) throw new Error('三角网需要至少 3 个轮廓点');
  const wires = paint.wires ?? [];
  const faces = paint.faces;
  const keptAll = faces === undefined || !isMeshShape(faces);
  if (keptAll) {
    if (faces === undefined) {
      if (wires.length > 0) throw new Error('只有线没有面，无法生成三角网：先围出至少一个面');
      return {
        points: points.map(([x, y]): [number, number] => [x, y]),
        faces: [{ loop: points.map((_, index) => index) }],
        wires: wires.map(([a, b]): [number, number] => [a, b]),
        rawOrder: points.map((_, index) => index),
        keptAll: true,
      };
    }
    if (faces.length === 0) throw new Error('没有面，无法生成三角网：先围出至少一个面');
    return {
      points: points.map(([x, y]): [number, number] => [x, y]),
      faces: cloneFaces(faces),
      wires: wires.map(([a, b]): [number, number] => [a, b]),
      rawOrder: points.map((_, index) => index),
      keptAll: true,
    };
  }
  const loops = boundaryLoopsOf(faces);
  if (loops.length === 0) throw new Error('没有可三角化的边界环：先围出至少一个面');
  const groups = ringGroupsOf(loops, points);
  const remap = new Map<number, number>();
  const compact: [number, number][] = [];
  const rawOrder: number[] = [];
  const mapIndex = (raw: number): number => {
    const hit = remap.get(raw);
    if (hit !== undefined) return hit;
    const point = points[raw];
    if (point === undefined) throw new Error(`边界环引用了越界点 ${raw}`);
    const index = compact.length;
    remap.set(raw, index);
    compact.push([point[0], point[1]]);
    rawOrder.push(raw);
    return index;
  };
  const compactLoops = loops.map((ring) => ring.map(mapIndex));
  const namedFaces: Face[] = groups.map(({ outer, holes }) => {
    const loop = compactLoops[outer]!;
    return holes.length > 0 ? { loop, holes: holes.map((hole) => compactLoops[hole]!) } : { loop };
  });
  const keptWires: [number, number][] = [];
  for (const [a, b] of wires) {
    const ra = remap.get(a);
    const rb = remap.get(b);
    if (ra !== undefined && rb !== undefined) keptWires.push([ra, rb]);
  }
  return { points: compact, faces: namedFaces, wires: keptWires, rawOrder, keptAll: false };
}

export interface TriangulateOutcome {
  readonly part: Part;
}

/**
 * 生成 / 重建真三角面网格。`from` 是实时会话基准：
 *   · 首次进入 dock 时 `from` 与当前 paint 同一对象，权重按来源原始点下标取；
 *   · 同一会话里继续调密度时，上一版预览的基底权重就是当前 `wts` 的前 baseCount 行。
 * 改密度始终从同一份 `from` 的边界重算，不会叠点。
 */
export function triangulatePartOf(part: Part, density: number, from?: ShapePaint): Part {
  if (!partAbilitiesOf(part).geometry) {
    throw new Error(`部件 "${part.id}" 不是可三角化的 points 几何`);
  }
  const current = part.paint as ShapePaint;
  const source = from ?? current;
  const sameSource = from === undefined || from === current;
  const base = baseSourceOf(source);
  const baseCount = base.points.length;
  if (baseCount < 3) throw new Error('三角网需要至少 3 个轮廓点');
  const spacing = spacingOf(base.points, density);
  const refined = refineTriangulate(base.points, base.faces, spacing);
  if (refined.tris.length === 0) throw new Error('三角化失败：面可能退化或自相交，检查轮廓后重试');
  const appended = refined.points.slice(baseCount);
  const finalPoints: [number, number][] = [
    ...base.points.map(([x, y]): [number, number] => [x, y]),
    ...appended.map(([x, y]): [number, number] => [round4(x), round4(y)]),
  ];
  const triFaces = refined.tris.map((tri) => ({ loop: [tri[0], tri[1], tri[2]] }));
  const stored: ShapePaint = {
    ...source,
    points: finalPoints,
    faces: triFaces,
    ...(base.wires.length > 0 ? { wires: base.wires } : {}),
  };
  if (base.wires.length === 0) {
    const { wires: _drop, ...withoutWires } = stored;
    void _drop;
    return finishPart({ ...part, paint: withoutWires }, base, refined.tris, appended.length, sameSource);
  }
  return finishPart({ ...part, paint: stored }, base, refined.tris, appended.length, sameSource);
}

function finishPart(
  part: Part,
  base: TriBase,
  tris: readonly (readonly [number, number, number])[],
  appendedCount: number,
  sameSource: boolean,
): Part {
  const paint = part.paint as ShapePaint;
  const finalPoints = paint.points ?? [];
  const box = meshBoxOf(finalPoints);
  let next: Part = { ...part, box: { x: box.x, y: box.y, w: box.w, h: box.h } };
  if (part.wts === undefined) return next;
  const baseCount = base.points.length;
  const sourceRows = part.wts;
  const rows: WtsRow[] = sameSource
    ? base.rawOrder.map((rawIndex) => sourceRows[rawIndex] ?? null)
    : Array.from({ length: baseCount }, (_value, index) => sourceRows[index] ?? null);
  const boundaryRows = rows.map(rowToVec);
  const solved = solveInteriorWeights(tris, baseCount, boundaryRows, appendedCount);
  for (let index = 0; index < appendedCount; index += 1) {
    rows.push(vecToRow(solved.get(baseCount + index) ?? new Map()));
  }
  next = { ...next, wts: rows };
  return next;
}

function clampDensity(density: number): number {
  if (!Number.isFinite(density)) return 4;
  return Math.min(6, Math.max(1, Math.round(density)));
}

function spacingOf(points: readonly Point[], density: number): number {
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  for (const [x, y] of points) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  const diag = Math.hypot(x1 - x0, y1 - y0);
  const safe = Math.max(diag, 1e-3);
  return safe / (6 * clampDensity(density));
}

type Vec = Map<string, number>;

function rowToVec(row: WtsRow): Vec {
  const out: Vec = new Map();
  if (row === null) return out;
  let sum = 0;
  for (const weight of row) {
    if (!(weight.w > 0) || weight.bone === '') continue;
    out.set(weight.bone, (out.get(weight.bone) ?? 0) + weight.w);
    sum += weight.w;
  }
  if (sum > 0) for (const [bone, w] of out) out.set(bone, w / sum);
  return out;
}

/** 三角网内部点权重：在三角形网格上做调和插值（Laplace 平均），边界直接用编辑原始点权重。 */
function solveInteriorWeights(
  tris: readonly (readonly [number, number, number])[],
  interiorStart: number,
  boundaryRows: readonly Vec[],
  count: number,
): Map<number, Vec> {
  const neighbors = new Map<number, Set<number>>();
  for (let i = 0; i < count; i += 1) neighbors.set(interiorStart + i, new Set());
  for (const tri of tris) {
    for (let v = 0; v < 3; v += 1) {
      const a = tri[v]!; const b = tri[(v + 1) % 3]!; const c = tri[(v + 2) % 3]!;
      if (a < interiorStart || a >= interiorStart + count) continue;
      const set = neighbors.get(a)!;
      if (b !== a) set.add(b);
      if (c !== a) set.add(c);
    }
  }
  const empty: Vec = new Map();
  const values = new Map<number, Vec>();
  for (const [node, set] of neighbors) {
    const fixed = [...set].filter((n) => n < interiorStart).map((n) => boundaryRows[n] ?? empty);
    values.set(node, averageVec(fixed));
  }
  for (let iter = 0; iter < 160; iter += 1) {
    for (const [node, set] of neighbors) {
      if (set.size === 0) continue;
      let sum = 0;
      const acc: Vec = new Map();
      for (const n of set) {
        const vec = n < interiorStart ? (boundaryRows[n] ?? empty) : (values.get(n) ?? empty);
        if (vec.size === 0) continue;
        sum += 1;
        for (const [bone, w] of vec) acc.set(bone, (acc.get(bone) ?? 0) + w);
      }
      if (sum > 0) {
        let total = 0;
        for (const w of acc.values()) total += w;
        if (total > 0) for (const [bone, w] of acc) acc.set(bone, w / total);
        values.set(node, acc);
      }
    }
  }
  return values;
}

function averageVec(list: readonly Vec[]): Vec {
  const out: Vec = new Map();
  if (list.length === 0) return out;
  for (const vec of list) for (const [bone, w] of vec) out.set(bone, (out.get(bone) ?? 0) + w);
  let total = 0;
  for (const w of out.values()) total += w;
  if (total > 0) for (const [bone, w] of out) out.set(bone, w / total);
  return out;
}

function vecToRow(vec: Vec): WtsRow {
  const entries = [...vec.entries()].filter(([, w]) => w > 1e-5).sort(([a], [b]) => a.localeCompare(b));
  const sum = entries.reduce((acc, [, w]) => acc + w, 0);
  if (!(sum > 0)) return null;
  return entries.map(([bone, w]): WtsWeight => ({ bone, w: w / sum }));
}