// B8l · 逐点权重与静息世界变形（对应的 draw 是 `rig/pose.js` 的 `softDeformer`）
//
// 2026-12-18 绑定脱钩后的口径：
//   · 部件几何（box / points / strokes / rot / pivot）始终存在**静息原型空间**，与绑不绑骨、绑哪根骨无关；
//   · `bone / binds / wts` 只写关系，不再充当几何坐标基准帧；
//   · 渲染期先把原始点绕 `pivot` 自转并乘 `unit` 得到静息世界点，再对每根权重骨做
//     `rest[bone] → now[bone]` 的 `rigidAt` 刚体变换，按权重加权；
//   · 没有 `wts` 时退回主骨 `bone`（或 `binds[0]`）的"全部顶点权重 1"。
import type { FigProto, Part } from '../../contract/schema/fig.ts';
import { DEG, IDENTITY_FRAME, cornersOf, framesOf, pivotOf } from './fig-frames.ts';
import type { Frame, Pose } from './fig-frames.ts';
import { runtimeShapeOf, shapeMeshRawOf } from './fig-shape.ts';
import type { CanonicalMesh, MeshPoint, ShapeMesh } from './fig-shape.ts';
import { partAbilitiesOf } from './part-kind.ts';

export interface Weight {
  readonly bone: string;
  readonly w: number;
}

/** 部件的主绑定骨：`bone` 优先，没有就取 `binds[0]`。 */
function primaryBoneOf(part: Part): string | undefined {
  return part.bone ?? part.binds?.[0];
}

/** 一个点的权重；没有 `wts` 时退回主绑定骨的全 1。 */
export function weightsAt(part: Part, index: number): readonly Weight[] {
  if (part.wts !== undefined) {
    const weights = part.wts[index];
    if (weights === null || weights === undefined) return [];
    return normalizeWeights(weights);
  }
  const primary = primaryBoneOf(part);
  return primary === undefined ? [] : [{ bone: primary, w: 1 }];
}

/** 去零、同骨合并、按和归一；空表返回空数组（`wts` 的 `null` 仍由调用方保留）。 */
export function normalizeWeights(weights: readonly Weight[]): Weight[] {
  const out: Weight[] = [];
  let sum = 0;
  for (const weight of weights) {
    if (!(weight.w > 0) || weight.bone === '') continue;
    const found = out.find((item) => item.bone === weight.bone);
    if (found === undefined) out.push({ bone: weight.bone, w: weight.w });
    else out[out.indexOf(found)] = { bone: found.bone, w: found.w + weight.w };
    sum += weight.w;
  }
  if (!(sum > 0)) return [];
  return out.map((item) => ({ bone: item.bone, w: Math.round((item.w / sum) * 1e6) / 1e6 }));
}

/** 一套静息 / 当前帧，只解一次，供逐点蒙皮复用。 */
export interface SkinFrames {
  readonly rest: ReadonlyMap<string, Frame>;
  readonly now: ReadonlyMap<string, Frame>;
}

export function skinFramesOf(proto: FigProto, pose: Pose): SkinFrames {
  return { rest: framesOf(proto, undefined), now: framesOf(proto, pose) };
}

/** 绕支点自转（与 `fig-frames.ts` 的 `cornersOf` 同一条顺序）。 */
function withPartRot(part: Part, [px, py]: MeshPoint): MeshPoint {
  const rad = (part.rot ?? 0) * DEG;
  if (rad === 0) return [px, py];
  const [cx, cy] = pivotOf(part);
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return [cx + (px - cx) * cos - (py - cy) * sin, cy + (px - cx) * sin + (py - cy) * cos];
}

/** 静息原型空间的原始点 → 静息世界（自转后乘 unit；不含任何骨帧）。 */
function restVisualOf(part: Part, point: MeshPoint, unit: number): MeshPoint {
  const [px, py] = withPartRot(part, point);
  return [px * unit, py * unit];
}

/** 把一个静息世界点按 `from → to` 的骨帧做刚体变换（draw 的 `rigidAt`）。 */
export function rigidAt(point: MeshPoint, from: Frame, to: Frame): MeshPoint {
  const rad = (to.ang - from.ang) * DEG;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = point[0] - from.x;
  const dy = point[1] - from.y;
  return [to.x + dx * cos - dy * sin, to.y + dx * sin + dy * cos];
}

/** 单骨刚体变换的 `from → to`；未绑骨返回 null，骨不存在则抛。 */
export function partRigidOf(part: Part, frames: SkinFrames): { readonly from: Frame; readonly to: Frame } | null {
  const id = primaryBoneOf(part);
  if (id === undefined) return null;
  const from = frames.rest.get(id);
  const to = frames.now.get(id);
  if (from === undefined || to === undefined) throw new Error(`部件 "${part.id}" 绑定的骨 "${id}" 不存在`);
  return { from, to };
}

/** 按给定权重蒙皮一个点：空权重 = 保持静息世界（draw 的 `null` 点）。 */
function skinPointWith(part: Part, frames: SkinFrames, point: MeshPoint, weights: readonly Weight[], unit: number): MeshPoint {
  const p0 = restVisualOf(part, point, unit);
  if (weights.length === 0) return p0;
  let x = 0;
  let y = 0;
  for (const weight of weights) {
    const from = frames.rest.get(weight.bone);
    const to = frames.now.get(weight.bone);
    if (from === undefined || to === undefined) throw new Error(`权重骨 "${weight.bone}" 不存在`);
    const q = rigidAt(p0, from, to);
    x += q[0] * weight.w;
    y += q[1] * weight.w;
  }
  return [x, y];
}

/**
 * 规范化网格顶点（平滑边界 + 额外点）的权重：
 *   · 平滑边界顶点按 `sources`（最近原始环线段 a→b,t）线性混合两端原始权重；
 *   · 额外点按来源原始点索引取权重。
 * 这样蒙皮吃的是**静息时生成的同一套顶点**，平滑拓扑不会随摆姿改变，显式三角网索引也不会错位。
 */
function canonicalWeightsAt(part: Part, mesh: CanonicalMesh, index: number): readonly Weight[] {
  const source = mesh.sources[index];
  if (source === undefined) return [];
  if (index >= mesh.boundary || source.a === source.b || source.t <= 0) return weightsAt(part, source.a);
  if (source.t >= 1) return weightsAt(part, source.b);
  const a = weightsAt(part, source.a);
  const b = weightsAt(part, source.b);
  if (a.length === 0) return b;
  if (b.length === 0) return a;
  const table = new Map<string, number>();
  for (const weight of a) table.set(weight.bone, (table.get(weight.bone) ?? 0) + weight.w * (1 - source.t));
  for (const weight of b) table.set(weight.bone, (table.get(weight.bone) ?? 0) + weight.w * source.t);
  return normalizeWeights([...table].map(([bone, w]) => ({ bone, w })));
}

/**
 * 原始几何点的静息世界坐标（不蒙皮、不平滑）。
 *
 * 归点笔刷必须吃这一份：`skinMeshOf` 会按 `tension` 生成新点，那些点没有权重索引，
 * 用平滑后的点画圈会出现“圈住了一个根本刷不到的插值点”。
 */
export function restPointsOf(part: Part, unit: number): readonly MeshPoint[] {
  const raw = shapeMeshRawOf(part);
  if (raw === null) return [];
  return raw.points.map((point) => restVisualOf(part, point, unit));
}

/**
 * 几何实例的蒙皮网格：显式三角网 + 无平滑时直接蒙皮编辑原始点（含内部点）；
 * 有 tension 时先在静息态派生 canonical 平滑网格（保留显式内部点），再对固定顶点逐点蒙皮。
 * 不能先蒙皮原始点再重新平滑：fillet 的分支取决于摆姿后的夹角，点数会变，导致索引错位。
 */
export function skinMeshOf(part: Part, frames: SkinFrames, unit: number): ShapeMesh | null {
  const runtime = runtimeShapeOf(part);
  if (runtime === null) return null;
  const mesh = runtime.mesh;
  const points = mesh.points.map((point, index) =>
    skinPointWith(
      part,
      frames,
      point,
      runtime.raw ? weightsAt(part, index) : canonicalWeightsAt(part, runtime.canonical!, index),
      unit,
    ));
  return mesh.tris === undefined
    ? { points, faces: mesh.faces, wires: mesh.wires }
    : { points, faces: mesh.faces, wires: mesh.wires, tris: mesh.tris };
}

/**
 * 部件在实例局部坐标里的外轮廓点。几何实例走蒙皮网格；其余画法仍按
 * 主绑定骨单帧刚体（draw 的 `boundDef` 只对 `geo` 做点权重）。
 */
export function partPointsInSpaceOf(part: Part, frames: SkinFrames, unit: number): readonly MeshPoint[] {
  const weighted = part.wts !== undefined || (part.binds?.length ?? 0) > 1;
  if (weighted && partAbilitiesOf(part).mesh) {
    const mesh = skinMeshOf(part, frames, unit);
    if (mesh !== null) return mesh.points;
  }
  const rest = cornersOf(part, IDENTITY_FRAME, unit);
  const rigid = partRigidOf(part, frames);
  if (rigid === null) return rest;
  return rest.map((point) => rigidAt(point, rigid.from, rigid.to));
}