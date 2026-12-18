// 对象态删除选择集（draw 的 `selection.delete` → `deleteBoneTrees`）：先删部件，再逆序删骨树。
//
// draw 口径（`apps/paint/src/rig/bone.js:186-208` + `rig/skeleton.js:171-196`）：对象态里
// 选中的任意一根骨（包括子骨）代表它所在的**整棵骨树**——沿 parent 回到根，再把该根及其
// 全部后代一起删（`boneTreeIds`）。对象态没有"只删半棵"这回事，因为对象态骨是一个整体。
// 非对象态的骨架面板删单骨走 `deleteBoneOf`（draw 的 `deleteBone`：有子骨拒、只删叶），
// 不经过这里。
//
// `deleteBoneOf` 只收叶子；逆序（先叶子后根）刚好避开“还有子骨”的拒写，
// 被删骨上的绑定与权重由 `deleteBoneOf` 同步摘掉。
import type { FigProto } from '../../contract/schema/fig.ts';
import { boneScopeOf } from './fig-rig.ts';
import { deleteBoneOf } from './fig-struct.ts';
import { editPartOf } from './fig-part.ts';

export function deleteSelectionOf(
  proto: FigProto,
  edit: { readonly parts: readonly string[]; readonly bones: readonly string[] },
): FigProto {
  // 未知骨先拒（与旧链路同一条错误口径）；`boneScopeOf` 对找不到的 id 是静默跳过，
  // 不先校验的话「选了不存在的骨」会被当成空选择集、悄悄成功。
  for (const id of edit.bones) {
    if (!proto.bones.some((bone) => bone.id === id)) throw new Error(`原型里没有骨 "${id}"`);
  }
  let next = edit.parts.reduce((out, part) => editPartOf(out, { k: 'partDelete', part }), proto);
  // 与对象态骨树变换同一个作用域函数：选中骨所在的整棵树（回到根 + 全部后代），按原型树序
  // 返回（父先子后），倒着走就是先叶子后根。
  const scope = boneScopeOf(next, edit.bones);
  for (let i = scope.length - 1; i >= 0; i -= 1) next = deleteBoneOf(next, scope[i]!);
  return next;
}
