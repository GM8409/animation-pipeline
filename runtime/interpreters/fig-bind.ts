// 多骨绑定（draw 的 `bindRelation(bones, shapes)`，2026-12-13 用户拍板的口径）
//
// draw 是骨架 × 实例的笛卡尔积、对 `shape.binds` 静默 append，没有拓扑判据。
// 我们只放开**同一条骨链**（互为祖先/后代）：一个实例的几根影响骨必须同链，
// 分属两支的兄弟子骨混进来整批拒绝——那说明部件该拆，不是多绑一根能修好的。
//
// 权重照 draw 的 `bindShape`（`rig/weights.js:44`）走：
//  · 首次绑（还没有 `wts`）→ 铺全刚体基线；
//  · 已有 `wts` → 只追加 `binds`，一个权重数都不动（刷过的笔刷成果不许被顺手抹掉）。
// 因此一次绑 N 根骨，逐点权重仍只落在**第一根**锚骨上（1.0），其余骨等笔刷写入——
// 这是 draw 的落盘结果，不是漏写；`docs/reviews/2026-12-13-draw-weight-brush-render.md` 有出处。
import type { FigProto, Part } from '../../contract/schema/fig.ts';
import { bindPartOf } from './fig-struct.ts';
import { appendBindsOf, boundBoneIdsOf, chainOrderOf, withoutBonesOf } from './fig-chain.ts';

export { chainOrderOf };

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
  // 没绑过的块首次绑定只写主骨；已绑过的块沿用原主骨、只追加关系；几何始终存静息世界。
  // 跨分支旧绑定在 `appendBindsOf` 里统一拒绝，不再静默换基准骨把旧关系丢掉。
  const base = boundBoneIdsOf(part).length === 0 ? bindPartOf(proto, partId, chain[0]!).proto : proto;
  if (chain.length === 1) return base;
  return appendBindsOf(base, partId, chain);
}

/**
 * 解绑（draw `binding.js` 的 `unbindSelection`，2026-12-13 用户拍板）：
 * **有选中的骨只断这些骨**，没选骨才整件解绑。
 *
 * 只摘 `binds` / `wts`（主骨被摘时提升剩余第一根），几何与 `rot` 不动（draw `rig/weights.js`
 * 的 `unbindShape` 同样只摘关系）。某个点摘空后按 draw 写 `null`；整件关系摘空就删字段。
 */
export function unbindBonesOf(
  proto: FigProto,
  partIds: readonly string[],
  boneIds: readonly string[],
): { proto: FigProto; bone: string } {
  if (partIds.length === 0) throw new Error('没有选中的实例：解绑至少要一块');
  for (const id of boneIds) {
    if (!proto.bones.some((bone) => bone.id === id)) throw new Error(`原型里没有骨 "${id}"`);
  }
  let out = proto;
  let changed = 0;
  for (const id of partIds) {
    const part = out.parts.find((item) => item.id === id);
    if (part === undefined) throw new Error(`原型里没有部件 "${id}"`);
    if (boneIds.length === 0) {
      if (boundBoneIdsOf(part).length > 0) changed += 1;
      out = bindPartOf(out, id, null).proto;
      continue;
    }
    const next = unbindFromPart(part, boneIds);
    if (next === part) continue;
    changed += 1;
    out = { ...out, parts: out.parts.map((item) => (item.id === id ? next : item)) };
  }
  if (changed === 0) throw new Error('选中的骨与这些实例没有绑定关系：没有可解绑的');
  return { proto: out, bone: boneIds[0] ?? '' };
}

/** 从一块部件的绑定关系里摘掉选中的骨；没变化就返回原对象。 */
function unbindFromPart(part: Part, boneIds: readonly string[]): Part {
  return withoutBonesOf(part, new Set(boneIds));
}

/**
 * 骨的只读诊断（draw 的 `#boneDiag`）：这根骨挂了哪些零件、一共多少点。
 *
 * 只读、不写盘：排查"绑了却不动"时先看这里——0 零件就是没绑上，
 * 有零件但 0 点是零件没有点集（紧凑矩形 / path）。
 */
export function boneDiagOf(
  proto: FigProto,
  bone: string,
): { readonly id: string; readonly parts: number; readonly points: number; readonly text: string } {
  const bound = proto.parts.filter((part) => part.bone === bone || part.binds?.includes(bone) === true);
  const points = bound.reduce(
    (sum, part) => sum + (part.paint.type === 'shape' ? (part.paint.points?.length ?? 0) : 0),
    0,
  );
  return { id: bone, parts: bound.length, points, text: `${bone} · ${bound.length} 零件 · ${points} 点` };
}
