// 绑定关系的纯数据层：骨链判定、关系集合、追加入口。
//
// 2026-12-13 口径（见 docs/archs/arch-1.6.md「多骨绑定」）：
//   · 一个实例可以挂多节骨，但必须都在同一条骨链上（两两互为祖先/后代）；
//   · 分属两支的兄弟子骨混进来整批拒绝——那说明部件该拆；
//   · `part.bone` 只是主绑定关系（不再决定几何坐标系），追加绑定不改它、不动几何；
//   · `part.binds` 是能受哪些骨影响的集合；已有 `wts` 一个数都不动。
import type { FigProto, Part } from '../../contract/schema/fig.ts';
import { normalizeWeights } from './fig-skin.ts';
import { partPointsOf } from './part-kind.ts';

const round6 = (value: number): number => Math.round(value * 1e6) / 1e6;

/** `ancestor` 是不是 `id` 的（严格）祖先；沿 `parent` 往上走，环由 schema 守着。 */
export function isAncestorOf(proto: FigProto, ancestor: string, id: string): boolean {
  let cur = proto.bones.find((bone) => bone.id === id)?.parent ?? null;
  while (cur !== null) {
    if (cur === ancestor) return true;
    cur = proto.bones.find((bone) => bone.id === cur)?.parent ?? null;
  }
  return false;
}

/**
 * 选中骨能不能一起绑：必须同一条链（两两互为祖先/后代）。
 * 返回按树序（父 → 子）排好的 id；不合法就抛，调用方据此整批不写盘。
 */
export function chainOrderOf(proto: FigProto, boneIds: readonly string[]): readonly string[] {
  const unique = [...new Set(boneIds)];
  if (unique.length === 0) throw new Error('没有选中的骨：多骨绑定至少要一根');
  for (const id of unique) {
    if (!proto.bones.some((bone) => bone.id === id)) throw new Error(`原型里没有骨 "${id}"`);
  }
  for (const a of unique) {
    for (const b of unique) {
      if (a === b) continue;
      if (!isAncestorOf(proto, a, b) && !isAncestorOf(proto, b, a)) {
        throw new Error(`选中的骨不在同一条骨链上（${a} 与 ${b}）：多骨绑定只允许互为祖先/后代`);
      }
    }
  }
  return proto.bones.filter((bone) => unique.includes(bone.id)).map((bone) => bone.id);
}

/** 一块部件当前的全部绑定关系：主骨 `part.bone` 在前，`part.binds` 按原顺序去重补后。 */
export function boundBoneIdsOf(part: Part): readonly string[] {
  const out: string[] = [];
  if (part.bone !== undefined) out.push(part.bone);
  for (const id of part.binds ?? []) {
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

/**
 * 从一块部件的绑定关系里摘掉 `drop` 中的骨：同步清理 `bone / binds / wts`，剩余权重重新归一；
 * 主骨被摘时提升剩余第一根，摘空则三条关系字段全清。几何与 `rot` 一个数都不动。
 */
export function withoutBonesOf(part: Part, drop: ReadonlySet<string>): Part {
  const existing = boundBoneIdsOf(part);
  const remaining = existing.filter((id) => !drop.has(id));
  if (remaining.length === existing.length) return part;
  const next: Part = { ...part };
  delete next.bone;
  delete next.binds;
  delete next.wts;
  if (remaining.length === 0) return next;
  next.bone = part.bone !== undefined && remaining.includes(part.bone) ? part.bone : remaining[0]!;
  if (part.binds !== undefined || remaining.length > 1) next.binds = remaining;
  if (part.wts !== undefined) {
    let any = false;
    const wts = part.wts.map((row) => {
      if (row === null) return null;
      const kept = normalizeWeights(row.filter((weight) => !drop.has(weight.bone)));
      if (kept.length > 0) any = true;
      return kept.length > 0 ? kept : null;
    });
    if (any) next.wts = wts;
  }
  return next;
}

/** 每个点都按 `binds` 均分（draw 的 `rigidWeightsOf`）；没有显式点集就返回 undefined。 */
export function rigidBaselineOf(part: Part, binds: readonly string[]): Part['wts'] {
  const points = partPointsOf(part);
  if (points === undefined || binds.length === 0) return undefined;
  const w = round6(1 / binds.length);
  return points.map(() => binds.map((bone) => ({ bone, w })));
}

/**
 * 已绑部件追加同链骨（单根或一整条链）：
 *   · 先把「已有关系 + 新骨」并起来判链，跨分支直接抛，原 proto 一格不动；
 *   · 主骨沿用原 `part.bone`，几何存静息原型空间，不换坐标系、不动 `rot`；
 *   · `binds` 按现有顺序追加，已有 `wts` 原样保留；旧素材缺 `wts` 时按已有关系补基线。
 */
export function appendBindsOf(proto: FigProto, partId: string, boneIds: readonly string[]): FigProto {
  const part = proto.parts.find((item) => item.id === partId);
  if (part === undefined) throw new Error(`原型里没有部件 "${partId}"`);
  const existing = boundBoneIdsOf(part);
  if (existing.length === 0) throw new Error(`部件 "${partId}" 还没绑骨：先建立基准骨`);
  const chain = chainOrderOf(proto, [...existing, ...boneIds]);
  const added = chain.filter((id) => !existing.includes(id));
  if (added.length === 0) return proto;
  const wts = part.wts ?? rigidBaselineOf(part, existing);
  const next: Part = {
    ...part,
    binds: [...existing, ...added],
    ...(wts === undefined ? {} : { wts }),
  };
  return { ...proto, parts: proto.parts.map((item) => (item.id === partId ? next : item)) };
}