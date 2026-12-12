// 权重的整表写入与全刚体重置：从 `fig-part.ts` 分出来，只管 `wts / binds`，不碰点集与盒。
import type { FigProto, Part } from '../../contract/schema/fig.ts';
import { normalizeWeights } from './fig-skin.ts';
import type { Weight } from './fig-skin.ts';

type WeightRow = readonly Weight[] | null;

/** 整表替换逐点权重；空数组归成 `null`，权重归一，关系表与权重骨对齐。 */
export function setWeightsOf(
  proto: FigProto,
  edit: { readonly part: string; readonly wts: readonly WeightRow[]; readonly binds?: readonly string[] },
): FigProto {
  const index = proto.parts.findIndex((part) => part.id === edit.part);
  if (index < 0) throw new Error(`原型里没有部件 "${edit.part}"`);
  const target = proto.parts[index]!;
  if (target.paint.type !== 'shape' || target.paint.path !== undefined || target.paint.points === undefined) {
    throw new Error(`部件 "${edit.part}" 没有显式点集：权重只对几何实例成立`);
  }
  if (edit.wts.length !== target.paint.points.length) {
    throw new Error(`权重表必须与点集同长（${edit.wts.length} ≠ ${target.paint.points.length}）`);
  }
  const wts = edit.wts.map((weights) => {
    if (weights === null) return null;
    const normalized = normalizeWeights(weights);
    if (normalized.length === 0) return null;
    for (const weight of normalized) {
      if (!proto.bones.some((bone) => bone.id === weight.bone)) throw new Error(`权重骨 "${weight.bone}" 不存在`);
    }
    return normalized;
  });
  const used = wts.flatMap((weights) => weights ?? []).map((weight) => weight.bone);
  const binds = [...new Set([...(edit.binds ?? target.binds ?? []), ...used])];
  for (const bone of binds) {
    if (!proto.bones.some((item) => item.id === bone)) throw new Error(`绑定骨 "${bone}" 不存在`);
  }
  for (const bone of used) {
    if (!binds.includes(bone)) throw new Error(`权重骨 "${bone}" 不在 binds 里`);
  }
  const next: Part = { ...target, wts };
  if (binds.length === 0) delete next.binds;
  else next.binds = binds;
  // 全 null 是「所有点都关掉权重」，不是「回到全刚体」：后者要删 wts，让退化全 1 生效。
  // 这里必须保留整张表，否则最后一笔摘骨会把整块几何瞬间弹回全权重。
  const parts = proto.parts.map((part, i) => (i === index ? next : part));
  return { ...proto, parts };
}

/** 整个骨架打回全刚体：骨半径归零，有 binds 的部件按 binds 铺等权基线，其余删表（draw 的 `resetWeightsRigid`）。 */
export function resetWeightsOf(proto: FigProto): FigProto {
  const bones = proto.bones.map((bone) => {
    if (bone.wtR === undefined) return bone;
    const next = { ...bone };
    delete next.wtR;
    return next;
  });
  const parts = proto.parts.map((part) => {
    const ids = part.binds ?? [];
    const points = part.paint.type === 'shape' ? part.paint.points : undefined;
    if (ids.length === 0 || points === undefined) {
      if (part.wts === undefined) return part;
      const next = { ...part };
      delete next.wts;
      return next;
    }
    const share = Math.round((1 / ids.length) * 1e6) / 1e6;
    return { ...part, wts: points.map(() => ids.map((bone) => ({ bone, w: share }))) };
  });
  return { ...proto, bones, parts };
}
