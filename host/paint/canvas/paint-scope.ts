// 编辑 · 骨的作用域（draw `modePolicy.editBoneScopeIds`）：
// 只显示进入时选中骨所在的整棵骨树——沿 parent 上溯到根，再把该根全部后代纳入；
// 其它骨树的骨架与部件一律不画、也点不到。
//
// draw 用 `state.editBoneIds` 在进入时锁定、按树实时展开；这里没有进入快照，
// 按当前选中骨（多选优先，否则当前骨）动态推导，展开口径与 draw 一致。
import type { Part } from '../../../contract/fig-types.ts';
import { boneScopeOf } from '../../../runtime/interpreters/fig-rig.ts';
import type { CanvasProto } from './paint-canvas-geom.ts';

/**
 * 选中骨所属的整棵树 id；空选择 = null（不限制，全骨架可见）。
 * 树展开复用 runtime 的 `boneScopeOf`（上溯根 + 后代并集），不在画布再推一份后代。
 */
export function editBoneScopeIds(
  proto: CanvasProto,
  selected: readonly string[],
): readonly string[] | null {
  if (selected.length === 0) return null;
  const scope = boneScopeOf(proto, selected);
  return scope.length > 0 ? scope : null;
}

/** 部件绑到哪些骨（draw `boundToBones`：`bind.bone` + `binds` 表）。 */
export function partBoundBones(part: Part): readonly string[] {
  const list: string[] = [];
  if (part.bone != null) list.push(part.bone);
  if (Array.isArray(part.binds)) list.push(...part.binds);
  return list;
}

/**
 * 部件是否在作用域内：scope 为空 = 全部可见；否则必须绑到作用域骨树上。
 * 未绑定 / 绑到其它骨树的部件在编辑 · 骨下隐藏（draw `shapeInSpace` scope='tree'）。
 */
export function partInScope(part: Part, scope: ReadonlySet<string> | null): boolean {
  if (scope === null) return true;
  return partBoundBones(part).some((id) => scope.has(id));
}
