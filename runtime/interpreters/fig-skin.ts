// B8l · 逐点权重（draw 的 `shape.binds` / `shape.wts`）
//
// 为什么单独成文件：`fig-frames.ts` 只解骨链（一根骨一个 Frame），
// 而蒙皮要回答"一个点同时受几根骨影响、各几成"。这条链一改，`drawFig` / `measure` /
// 吸附三处必须同时改，否则画面上就会出现"画在这里、框在那里"。
//
// 与 draw 的对应（`apps/paint/src/rig/pose.js:100-124` 的 `softDeformer`）：
//   rest 帧：静息骨世界；now 帧：当前姿态骨世界
//   `wts[i] = [{ bone, w }]`，权重归一到 1；`null` = 该点静止
//   点先按 `part.rot` 绕 box 中心转，再乘 unit、按 `part.bone` 的静息帧落到静息世界；
//   之后对每根权重骨做 `rest[bone] → now[bone]` 的刚体变换，按 w 加权求和。
//
// `part.bone` 仍是坐标基准帧：点集写在这个骨的静息局部坐标里。没有 `wts` 时它就是
// "全部顶点权重 1"的退化形式，与旧变换链逐点等价。
import type { FigProto, Part } from '../../contract/schema/fig.ts';
import { DEG, IDENTITY_FRAME, frameOfPart } from './fig-frames.ts';
import type { Frame } from './fig-frames.ts';
import { cornersOf, framesOf } from './fig-frames.ts';
import type { Pose } from './fig-frames.ts';
import { shapeMeshRawOf, smoothShapeMesh } from './fig-shape.ts';
import type { MeshPoint, ShapeMesh } from './fig-shape.ts';

export interface Weight {
  readonly bone: string;
  readonly w: number;
}

/** 一个点的权重；没有 `wts` 时退回 `part.bone` 的全 1。 */
export function weightsAt(part: Part, index: number): readonly Weight[] {
  if (part.wts !== undefined) {
    const weights = part.wts[index];
    if (weights === null || weights === undefined) return [];
    return normalizeWeights(weights);
  }
  return part.bone === undefined ? [] : [{ bone: part.bone, w: 1 }];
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

/** 绕 box 中心自转（与 `fig-frames.ts` 的 `cornersOf` 同一条顺序）。 */
function withPartRot(part: Part, [px, py]: MeshPoint): MeshPoint {
  const rad = (part.rot ?? 0) * DEG;
  if (rad === 0) return [px, py];
  const cx = part.box.x + part.box.w / 2;
  const cy = part.box.y + part.box.h / 2;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return [cx + (px - cx) * cos - (py - cy) * sin, cy + (px - cx) * sin + (py - cy) * cos];
}

/** 静息局部点 → 静息世界：按 `part.bone` 的静息帧落位；没有骨就是实例局部。 */
function toRestWorld(part: Part, rest: ReadonlyMap<string, Frame>, point: MeshPoint, unit: number): MeshPoint {
  const frame = part.bone === undefined ? IDENTITY_FRAME : rest.get(part.bone);
  if (frame === undefined) throw new Error(`部件 "${part.id}" 的基准骨 "${part.bone}" 不存在`);
  const [px, py] = withPartRot(part, point);
  const x = px * unit;
  const y = py * unit;
  const cos = Math.cos(frame.ang * DEG);
  const sin = Math.sin(frame.ang * DEG);
  return [frame.x + x * cos - y * sin, frame.y + x * sin + y * cos];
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

/** 单点蒙皮：无权重 = 保持静息世界（draw 的 `null` 点）。 */
function skinPoint(
  part: Part,
  rest: ReadonlyMap<string, Frame>,
  now: ReadonlyMap<string, Frame>,
  point: MeshPoint,
  index: number,
  unit: number,
): MeshPoint {
  const p0 = toRestWorld(part, rest, point, unit);
  const weights = weightsAt(part, index);
  if (weights.length === 0) return p0;
  let x = 0;
  let y = 0;
  for (const weight of weights) {
    const from = rest.get(weight.bone);
    const to = now.get(weight.bone);
    if (from === undefined || to === undefined) throw new Error(`权重骨 "${weight.bone}" 不存在`);
    const q = rigidAt(p0, from, to);
    x += q[0] * weight.w;
    y += q[1] * weight.w;
  }
  return [x, y];
}

/**
 * 原始几何点的静息世界坐标（不蒙皮、不平滑）。
 *
 * 归点笔刷必须吃这一份：`skinMeshOf` 会按 `tension` 生成新点，那些点没有权重索引，
 * 用平滑后的点画圈会出现“圈住了一个根本刷不到的插值点”。
 */
export function restPointsOf(part: Part, rest: ReadonlyMap<string, Frame>, unit: number): readonly MeshPoint[] {
  const raw = shapeMeshRawOf(part);
  if (raw === null) return [];
  return raw.points.map((point) => toRestWorld(part, rest, point, unit));
}

/**
 * 几何实例的蒙皮网格：原始点索引取权重 → 逐点混合 → 再按 `tension` 平滑。
 * 平滑必须在蒙皮之后：平滑会生成新点，那些新点没有权重可查。
 */
export function skinMeshOf(part: Part, frames: SkinFrames, unit: number): ShapeMesh | null {
  const raw = shapeMeshRawOf(part);
  if (raw === null) return null;
  const points = raw.points.map((point, index) => skinPoint(part, frames.rest, frames.now, point, index, unit));
  const tension = part.paint.type === 'shape' ? (part.paint.tension ?? 0) : 0;
  return smoothShapeMesh({ points, faces: raw.faces, wires: raw.wires }, tension);
}

/**
 * 部件在实例局部坐标里的外轮廓点。几何实例走蒙皮网格；path / text / media 仍按
 * 单帧刚体（它们没有逐点权重，draw 也只在 `geo` 上做点权重）。
 */
export function partPointsInSpaceOf(part: Part, frames: SkinFrames, unit: number): readonly MeshPoint[] {
  const weighted = part.wts !== undefined || (part.binds?.length ?? 0) > 1;
  if (weighted && part.paint.type === 'shape' && part.paint.path === undefined) {
    const mesh = skinMeshOf(part, frames, unit);
    if (mesh !== null) return mesh.points;
  }
  return cornersOf(part, frameOfPart(frames.now, part), unit);
}
