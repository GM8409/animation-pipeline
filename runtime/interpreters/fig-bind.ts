// 多骨绑定（draw 的 `bindRelation(bones, shapes)`，2026-12-13 用户拍板的口径）
//
// draw 是骨架 × 实例的笛卡尔积、对 `shape.binds` 静默 append，没有拓扑判据。
// 我们只放开**同一条骨链**（互为祖先/后代）：一个实例的几根影响骨必须同链，
// 分属两支的子骨混进来整批拒绝——那说明部件该拆，不是多绑一根能修好的。
//
// 权重照 draw 的 `bindShape`（`rig/weights.js:44`）走：
//  · 首次绑（还没有 `wts`）→ 铺全刚体基线；
//  · 已有 `wts` → 只追加 `binds`，一个权重数都不动（刷过的笔刷成果不许被顺手抹掉）。
// 因此一次绑 N 根骨，逐点权重仍只落在**第一根**锚骨上（1.0），其余骨等笔刷写入——
// 这是 draw 的落盘结果，不是漏写；`docs/reviews/2026-12-13-draw-weight-brush-render.md` 有出处。
import type { FigProto, Part } from '../../contract/schema/fig.ts';
import { bindPartOf } from './fig-struct.ts';

/** `ancestor` 是不是 `id` 的（严格）祖先；沿 `parent` 往上走，环由 schema 守着。 */
function isAncestorOf(proto: FigProto, ancestor: string, id: string): boolean {
  let cur = proto.bones.find((bone) => bone.id === id)?.parent ?? null;
  while (cur !== null) {
    if (cur === ancestor) return true;
    cur = proto.bones.find((bone) => bone.id === cur)?.parent ?? null;
  }
  return false;
}

/**
 * 选中骨能不能一起绑：必须同一条链（两两互为祖先/后代）。
 * 返回**按树序**（父 → 子）排好的 id，绑定顺序与 draw 的笛卡尔积一致，锚骨取第一位。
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

/** 一块实例挂到一条骨链：整批原子——任一块不合规就抛，调用方据此不写盘。 */
export function bindChainOf(
  proto: FigProto,
  partIds: readonly string[],
  boneIds: readonly string[],
): { proto: FigProto; bone: string } {
  if (partIds.length === 0) throw new Error('没有选中的实例：批量绑定至少要一块');
  const chain = chainOrderOf(proto, boneIds);
  let out = proto;
  for (const id of partIds) out = bindChainToPart(out, id, chain);
  return { proto: out, bone: chain[0]! };
}

function bindChainToPart(proto: FigProto, partId: string, chain: readonly string[]): FigProto {
  const part = proto.parts.find((item) => item.id === partId);
  if (part === undefined) throw new Error(`原型里没有部件 "${partId}"`);
  const bound = part.bone;
  if (bound !== undefined && !chain.includes(bound)) {
    throw new Error(`绑定失败：「${partId}」已绑在 ${bound} 上，不在选中的骨链里；先「取消绑定」再绑`);
  }
  // 基准骨（坐标系）不换：已绑的骨在链里就继续用它，没绑才按链首落位。
  const anchor = bound ?? chain[0]!;
  const base = bound === undefined ? bindPartOf(proto, partId, anchor).proto : proto;
  const target = base.parts.find((item) => item.id === partId)!;
  const extra = chain.filter((id) => id !== anchor);
  const binds0 = target.binds ?? [anchor];
  const added = extra.filter((id) => !binds0.includes(id));
  if (added.length === 0) return base;
  // draw 的基线只在“第一次有 binds 且还没有 wts”时铺一次；这里给旧素材补同一条基线，
  // 否则 `binds.length > 1` 而没有 wts 过不了 schema（多骨时必须逐点写清跟谁）。
  const wts = target.wts ?? rigidBaselineOf(target, binds0);
  const next: Part = { ...target, binds: [...binds0, ...added], ...(wts === undefined ? {} : { wts }) };
  return { ...base, parts: base.parts.map((item) => (item.id === partId ? next : item)) };
}

/** 每个点都按 `binds` 均分（draw 的 `rigidWeightsOf`）；没有显式点集就返回 undefined。 */
function rigidBaselineOf(part: Part, binds: readonly string[]): Part['wts'] {
  if (part.paint.type !== 'shape' || part.paint.points === undefined || binds.length === 0) return undefined;
  const w = Math.round((1 / binds.length) * 1e6) / 1e6;
  return part.paint.points.map(() => binds.map((bone) => ({ bone, w })));
}
