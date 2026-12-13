// B8o · 对象态合并 / 布尔（draw 的 mergeSelectedShapes / trim / trimIn / union）
//
// 语义边界（用户 2026-12-13 拍板）：
//   - 合并 / 布尔只接受几何实例；碰到已绑骨（bone / binds / wts）整批拒绝，不静默解绑。
//   - 布尔要求恰好两件、同层、未锁定、单闭合面、无 wire、真有面积相交。
//   - 合并允许跨层，结果继承第一件（层内顺序最靠前）的样式与图层。
//
// 这里的点集是「世界坐标 / unit」：目标部件不绑骨、rot/pivot 被烘焙掉，渲染时只乘 unit。
import type { FigProto, Layer, Part } from '../../contract/schema/fig.ts';
import { framesOf } from './fig-frames.ts';
import { meshBoxOf, shapeMeshRawOf } from './fig-shape.ts';
import { restPointsOf } from './fig-skin.ts';
import { signedArea, boolRings } from './fig-bool-kernel.ts';
import type { Ring } from './fig-bool-kernel.ts';
import { pruneGroupsOf } from './layer-groups.ts';
import { layersOf } from './layers.ts';
import round4 from '../round.ts';

export type AreaOp = 'merge' | 'trim' | 'trimIn' | 'union';

export type AreaEdit =
  | { readonly k: 'merge'; readonly parts: readonly string[] }
  | { readonly k: 'trim'; readonly parts: readonly string[] }
  | { readonly k: 'trimIn'; readonly parts: readonly string[] }
  | { readonly k: 'union'; readonly parts: readonly string[] };

export interface AreaResult {
  readonly proto: FigProto;
  /** 合并 / 求并后只剩目标件；裁剪保留两件，选择集不缩。 */
  readonly select: readonly string[];
}

const EPS_AREA = 1e-9;

const labels: Readonly<Record<Exclude<AreaOp, 'merge'>, string>> = {
  trim: '裁剪',
  trimIn: '内裁剪',
  union: '求并',
};

function unitOf(proto: FigProto): number {
  return proto.unit !== undefined && proto.unit > 0 ? proto.unit : 1;
}

function layerOf(proto: FigProto, part: Part): Layer | undefined {
  const layers = layersOf(proto);
  return layers.find((layer) => layer.id === (part.layer ?? layers[0]?.id));
}

function uniquePartsOf(proto: FigProto, ids: readonly string[]): readonly Part[] {
  const unique = [...new Set(ids)];
  return unique.map((id) => {
    const part = proto.parts.find((item) => item.id === id);
    if (part === undefined) throw new Error(`原型里没有部件 "${id}"`);
    return part;
  });
}

function boundReason(part: Part): string {
  return `部件 "${part.id}" 已绑定骨，合并 / 布尔暂不支持：先解绑`;
}

function geometryReason(part: Part): string | null {
  if (part.paint.type !== 'shape' || part.paint.path !== undefined) return `部件 "${part.id}" 不是几何实例`;
  if (part.bone !== undefined || (part.binds?.length ?? 0) > 0 || part.wts !== undefined) return boundReason(part);
  return null;
}

function lockedReason(proto: FigProto, parts: readonly Part[]): string | null {
  for (const part of parts) {
    const layer = layerOf(proto, part);
    if (layer?.locked === true) return `部件 "${part.id}" 所在图层已锁定，请先解锁`;
  }
  return null;
}

/** 合并只要求可读几何；布尔先走一遍 plan，连结果多块也在这里报出来。 */
export function areaAvailability(proto: FigProto, op: AreaOp, ids: readonly string[]): { ok: boolean; reason: string } {
  const parts = uniquePartsOf(proto, ids);
  if (op === 'merge') {
    if (parts.length < 2) return { ok: false, reason: '先选择至少两个几何实例' };
    for (const part of parts) {
      const reason = geometryReason(part);
      if (reason !== null) return { ok: false, reason };
    }
    const locked = lockedReason(proto, parts);
    return locked === null ? { ok: true, reason: '' } : { ok: false, reason: locked };
  }

  const label = labels[op];
  if (parts.length !== 2) return { ok: false, reason: `${label}需要恰好选中两个实例` };
  for (const part of parts) {
    const reason = geometryReason(part);
    if (reason !== null) return { ok: false, reason };
  }
  const plan = planBooleanOf(proto, parts[0]!, parts[1]!, op);
  return plan.ok ? { ok: true, reason: '' } : plan;
}

function cleanRing(ring: readonly (readonly [number, number])[]): Ring {
  const out: [number, number][] = [];
  for (const point of ring) {
    const q: [number, number] = [point[0], point[1]];
    const last = out[out.length - 1];
    if (last !== undefined && Math.abs(last[0] - q[0]) < 1e-9 && Math.abs(last[1] - q[1]) < 1e-9) continue;
    out.push(q);
  }
  while (out.length > 1) {
    const first = out[0]!;
    const last = out[out.length - 1]!;
    if (Math.abs(first[0] - last[0]) > 1e-9 || Math.abs(first[1] - last[1]) > 1e-9) break;
    out.pop();
  }
  return out;
}

function shapeRingsOf(proto: FigProto, part: Part): readonly Ring[] | null {
  const mesh = shapeMeshRawOf(part);
  if (mesh === null || mesh.faces.length !== 1) return null;
  const world = restPointsOf(part, framesOf(proto, undefined), unitOf(proto));
  const face = mesh.faces[0]!;
  const outer = cleanRing(face.loop.map((index) => world[index]!));
  if (outer.length < 3) return null;
  const holes = (face.holes ?? [])
    .map((hole) => cleanRing(hole.map((index) => world[index]!)))
    .filter((ring) => ring.length >= 3);
  return [outer, ...holes];
}

function hasSharedArea(A: readonly Ring[], B: readonly Ring[]): boolean {
  return boolRings(A, B, 'intersect').some((ring) => Math.abs(signedArea(ring)) > EPS_AREA);
}

function splitRings(rings: readonly Ring[]): { outer: Ring[]; holes: Ring[] } {
  const outer: Ring[] = [];
  const holes: Ring[] = [];
  for (const ring of rings) {
    const clean = cleanRing(ring);
    if (clean.length < 3) continue;
    const area = signedArea(clean);
    if (area > EPS_AREA) outer.push(clean);
    else if (area < -EPS_AREA) holes.push(clean);
  }
  return { outer, holes };
}

function planBooleanOf(
  proto: FigProto,
  a: Part,
  b: Part,
  op: Exclude<AreaOp, 'merge'>,
): { ok: true; layer: Layer; bottom: Part; top: Part; outer: Ring; holes: readonly Ring[] } | { ok: false; reason: string } {
  const label = labels[op];
  const fail = `不可${label}：`;
  const la = layerOf(proto, a);
  const lb = layerOf(proto, b);
  if (la === undefined || lb === undefined) return { ok: false, reason: fail + '找不到实例所在图层' };
  if (la.locked || lb.locked) return { ok: false, reason: fail + '要求所在图层未锁定' };
  if (la.id !== lb.id) return { ok: false, reason: fail + '只支持同一图层内的两个几何实例' };

  const ringsA = shapeRingsOf(proto, a);
  const ringsB = shapeRingsOf(proto, b);
  if (ringsA === null || ringsB === null) return { ok: false, reason: fail + '需要两个单面闭合轮廓（多面 / 线框暂不支持）' };
  const ia = proto.parts.indexOf(a);
  const ib = proto.parts.indexOf(b);
  if (ia < 0 || ib < 0) return { ok: false, reason: fail + '找不到实例的层内顺序' };
  const bottom = ia < ib ? a : b;
  const top = ia < ib ? b : a;
  const A = ia < ib ? ringsA : ringsB;
  const B = ia < ib ? ringsB : ringsA;

  if (!hasSharedArea(A, B)) {
    return {
      ok: false,
      reason: fail + (op === 'trimIn' ? '两个实例没有可保留的重叠区域' : '两个实例没有相交区域'),
    };
  }

  let rings: Ring[];
  try {
    if (op === 'trim' && B.length > 1) {
      const diff = boolRings(A, [B[0]!], 'diff');
      // 下层整个落在刀洞里时 diff 是空集，但“洞 ∩ 下层”正是要留下的那块，不能跟着跳过。
      const islands = boolRings(B.slice(1), A, 'intersect');
      rings = islands.length > 0 ? boolRings(diff, islands, 'union') : diff;
    } else {
      rings = boolRings(A, B, op === 'trim' ? 'diff' : op === 'trimIn' ? 'intersect' : 'union');
    }
  } catch {
    return { ok: false, reason: fail + '轮廓可能自交或退化' };
  }

  const split = splitRings(rings);
  if (split.outer.length === 0) {
    return { ok: false, reason: fail + (op === 'trim' ? '下层实例被上层完全覆盖' : '结果为空') };
  }
  if (split.outer.length > 1) return { ok: false, reason: fail + '结果是多块，当前只支持单一外轮廓' };
  return { ok: true, layer: la, bottom, top, outer: split.outer[0]!, holes: split.holes };
}

export function areaEditOf(proto: FigProto, edit: AreaEdit): AreaResult {
  if (edit.k === 'merge') return mergeOf(proto, edit.parts);
  const parts = uniquePartsOf(proto, edit.parts);
  if (parts.length !== 2) throw new Error(`${labels[edit.k]}需要恰好选中两个实例`);
  const plan = planBooleanOf(proto, parts[0]!, parts[1]!, edit.k);
  if (!plan.ok) throw new Error(plan.reason);
  const next = applyRingsOf(proto, plan.bottom, plan.outer, plan.holes);
  if (edit.k !== 'union') {
    return { proto: next, select: [plan.bottom.id, plan.top.id] };
  }
  const parts2 = next.parts.filter((part) => part.id !== plan.top.id);
  return {
    proto: pruneGroupsOf({ ...next, parts: parts2 }),
    select: [plan.bottom.id],
  };
}

function mergeOf(proto: FigProto, ids: readonly string[]): AreaResult {
  const parts = uniquePartsOf(proto, ids);
  if (parts.length < 2) throw new Error('先选择至少两个几何实例');
  for (const part of parts) {
    const reason = geometryReason(part);
    if (reason !== null) throw new Error(reason);
  }
  const locked = lockedReason(proto, parts);
  if (locked !== null) throw new Error(locked);
  const rest = framesOf(proto, undefined);
  const unit = unitOf(proto);
  const points: [number, number][] = [];
  const faces: { loop: number[]; holes?: number[][] }[] = [];
  const wires: [number, number][] = [];
  for (const part of parts) {
    const mesh = shapeMeshRawOf(part);
    if (mesh === null) throw new Error(`部件 "${part.id}" 没有可合并的几何`);
    const world = restPointsOf(part, rest, unit);
    const offset = points.length;
    for (const [x, y] of world) points.push([round4(x / unit), round4(y / unit)]);
    for (const face of mesh.faces) {
      faces.push({
        loop: face.loop.map((index) => index + offset),
        ...(face.holes === undefined ? {} : { holes: face.holes.map((hole) => hole.map((index) => index + offset)) }),
      });
    }
    for (const [a, b] of mesh.wires) wires.push([a + offset, b + offset]);
  }

  const target = parts[0]!;
  const paint = {
    ...target.paint,
    points,
    ...(faces.length === 0 ? {} : { faces }),
    ...(wires.length === 0 ? {} : { wires }),
    radius: undefined,
    tension: 0,
  };
  const { rot: _rot, pivot: _pivot, ...base } = target;
  const merged = { ...base, paint, box: meshBoxOf(points) };
  const idsSet = new Set(parts.map((part) => part.id));
  const next = { ...proto, parts: [merged, ...proto.parts.filter((part) => !idsSet.has(part.id))] };
  return { proto: pruneGroupsOf(next), select: [target.id] };
}

function applyRingsOf(proto: FigProto, target: Part, outer: Ring, holes: readonly Ring[]): FigProto {
  const unit = unitOf(proto);
  const points: [number, number][] = outer.map(([x, y]) => [round4(x / unit), round4(y / unit)]);
  const loop = points.map((_, index) => index);
  const holeRings: number[][] = [];
  for (const hole of holes) {
    const start = points.length;
    for (const [x, y] of hole) points.push([round4(x / unit), round4(y / unit)]);
    holeRings.push(hole.map((_, index) => start + index));
  }
  const paint = {
    ...target.paint,
    points,
    faces: [{ loop, ...(holeRings.length === 0 ? {} : { holes: holeRings }) }],
    wires: undefined,
    radius: undefined,
    tension: 0,
  };
  const { rot: _rot, pivot: _pivot, ...base } = target;
  const next = { ...base, paint, box: meshBoxOf(points) };
  return { ...proto, parts: proto.parts.map((part) => (part.id === target.id ? next : part)) };
}
