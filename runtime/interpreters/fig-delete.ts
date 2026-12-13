// 对象态删除选择集（draw 的 `selection.delete`）：先删部件，再逆序删骨树。
//
// `deleteBoneOf` 只收叶子；逆序（先叶子后根）刚好避开“还有子骨”的拒写，
// 被删骨上的绑定与权重由 `deleteBoneOf` 同步摘掉。
import type { FigProto } from '../../contract/schema/fig.ts';
import { deleteBoneOf } from './fig-struct.ts';
import { editPartOf } from './fig-part.ts';

/** 选中骨 + 全部后代（按“先选中、后后代”的展开顺序；逆序走就是先叶子后根）。 */
function boneTreeIdsOf(proto: FigProto, ids: readonly string[]): string[] {
  const scope = new Set(ids);
  for (let changed = true; changed; ) {
    changed = false;
    for (const bone of proto.bones) {
      if (bone.parent !== null && scope.has(bone.parent) && !scope.has(bone.id)) {
        scope.add(bone.id);
        changed = true;
      }
    }
  }
  return [...scope];
}

export function deleteSelectionOf(
  proto: FigProto,
  edit: { readonly parts: readonly string[]; readonly bones: readonly string[] },
): FigProto {
  let next = edit.parts.reduce((out, part) => editPartOf(out, { k: 'partDelete', part }), proto);
  const scope = boneTreeIdsOf(next, edit.bones);
  for (let i = scope.length - 1; i >= 0; i -= 1) next = deleteBoneOf(next, scope[i]!);
  return next;
}
