// B8c0 · 组的纯函数补丁（建组 / 解组 / 清理）
//
// 抄的是 draw 的三个事实（`apps/paint/src/objects.js`）：
//   · 建组只在对象态、≥2 个、同一图层（我们的同构约束是"同一段"，schema 已保证成员在本段）；
//   · 建新组时先从旧组摘人，旧组不足两个成员就解散（`objects.js:233-236`）；
//   · 组名按"组合 N"取第一个空号（`objects.js:238-240`）。
//
// 与 `patch.ts` 分开只是为了行数与导出上限；这里不 import `patch.ts`（避免循环），
// 出错用 `GroupError`，调用方一律当"数据改不成"处理。
import type { Clip, Group } from '../../contract/schema/clip.ts';

export class GroupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GroupError';
  }
}

const sameList = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((item, i) => item === b[i]);

/** 组内成员顺序 = 本段里实例首次出现的顺序（draw 用 `layer.shapes` 的顺序）。 */
function ordered(clip: Clip, wanted: ReadonlySet<string>): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const behavior of clip.behaviors) {
    if (!wanted.has(behavior.id) || seen.has(behavior.id)) continue;
    seen.add(behavior.id);
    out.push(behavior.id);
  }
  // carry 进来的实例在本段没有行为，但可以被组合：按 entry 的顺序补在后面。
  for (const id of clip.entry) {
    if (!wanted.has(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  if (out.length !== wanted.size) {
    const missing = [...wanted].filter((id) => !seen.has(id));
    throw new GroupError(`这些 id 不在本段里，不能组合：${missing.join(' / ')}`);
  }
  return out;
}

/**
 * 建组：把选中的实例合成一个组。
 *
 * `ids` 里已有成员属于别的组时，先从旧组摘掉（draw 同一条）；旧组剩不到两个就删掉。
 * 传进来的 id 不足两个直接报错——"组"在 draw 里就是一个 ≥2 的概念，不造 1 人组。
 */
export function groupSelection(clip: Clip, ids: readonly string[]): Clip {
  const wanted = new Set(ids);
  if (wanted.size < 2) throw new GroupError(`组合至少需要两个实例（现在 ${wanted.size} 个）`);

  const members = ordered(clip, wanted);
  const kept: Group[] = [];
  for (const group of clip.groups ?? []) {
    const rest = group.ids.filter((id) => !wanted.has(id));
    if (rest.length >= 2) kept.push({ ...group, ids: rest });
  }

  const used = new Set(kept.map((group) => group.name));
  let n = 1;
  while (used.has(`组合 ${n}`)) n += 1;

  // id 跟着名字的序号走（`g1` ↔ "组合 1"）：名字唯一已由上面的空号搜索保证，
  // 不引入随机 uid——同一个操作在两次回放里必须算出同一个文件，否则撤销与基线都会飘。
  const next: Group = { id: `g${n}`, name: `组合 ${n}`, ids: members };
  return { ...clip, groups: [...kept, next] };
}

/** 解组：选中实例所属的组整个拆掉；成员与选择都不动（draw 的 `ungroupSelection`）。 */
export function ungroupSelection(clip: Clip, ids: readonly string[]): Clip {
  const wanted = new Set(ids);
  const groups = clip.groups ?? [];
  const kept = groups.filter((group) => !group.ids.some((id) => wanted.has(id)));
  if (kept.length === groups.length) throw new GroupError('选中的实例不在任何组里');
  return { ...clip, groups: kept.length === 0 ? undefined : kept };
}

/**
 * 清理：成员已经不存在的组，过滤成员后不足两个就删（draw 的 `pruneLayerGroups`）。
 *
 * 在**删实例之后**统一跑，而不是让 `removeInstance` 自己管组：draw 也是"一次操作跑完再 prune"
 * （`objects.js:374`），这样"删人"与"清组"是同一次写盘的同一份文档。
 */
export function pruneGroups(clip: Clip): Clip {
  const groups = clip.groups;
  if (groups === undefined) return clip;
  const known = new Set<string>([...clip.entry, ...clip.behaviors.map((behavior) => behavior.id)]);
  const kept: Group[] = [];
  for (const group of groups) {
    const ids = group.ids.filter((id) => known.has(id));
    if (ids.length >= 2) {
      if (!sameList(ids, group.ids)) kept.push({ ...group, ids });
      else kept.push(group);
    }
  }
  return { ...clip, groups: kept.length === 0 ? undefined : kept };
}
