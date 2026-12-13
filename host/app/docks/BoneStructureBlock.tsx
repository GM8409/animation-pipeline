// 单根的结构块：骨长（＋子骨 / 删骨）、换父骨、部件绑定。都要拿得到原型（`path !== null`）。
//
// 部件绑定（draw 的 `shape.binds` / `#bindInfo` / `#unbindBtn`）：列出这份素材的部件与各自的骨，
// 点一下绑/解绑。写 proto.json，几何一格不动。剪辑侧看不到这一区——它只认 `pose:<骨>`。
import type { BoneEdit } from '../../../runtime/bones.ts';
import { PartBinds } from './PartBinds.tsx';
import { BoneLenField } from './BoneLenField.tsx';
import { BoneParentField } from './BoneParentField.tsx';

export interface BoneStructureBlockProps {
  readonly bone: string;
  readonly path: string | null;
  readonly len: number | null;
  readonly parent?: { readonly parent: string | null; readonly options: readonly string[] };
  readonly onBone?: (path: string, change: BoneEdit) => void;
  readonly onDeleteBone?: (path: string, bone: string) => void;
  readonly addChildAction?: { readonly enabled: boolean; readonly reason: string };
  readonly deleteBoneAction?: { readonly enabled: boolean; readonly reason: string };
  /** 这份素材的部件与各自的骨（`bone` 空 = 没绑）。绑定是素材事实，写在 proto.json。 */
  readonly parts?: readonly { readonly id: string; readonly bone: string | null }[];
  /** 绑 / 解绑：`bone` 为 null = 解绑；几何保持不动（draw 的 bind 不改变外观）。 */
  readonly onBindPart?: (path: string, part: string, bone: string | null) => void;
}

export function BoneStructureBlock({
  bone,
  path,
  len,
  parent,
  onBone,
  onDeleteBone,
  addChildAction,
  deleteBoneAction,
  parts,
  onBindPart,
}: BoneStructureBlockProps) {
  return (
    <>
      {path !== null && len !== null && onBone !== undefined ? (
        <BoneLenField
          bone={bone}
          path={path}
          len={len}
          onBone={onBone}
          onDeleteBone={onDeleteBone}
          addChildAction={addChildAction}
          deleteBoneAction={deleteBoneAction}
        />
      ) : null}
      {path !== null && parent !== undefined && onBone !== undefined ? (
        <BoneParentField bone={bone} path={path} parent={parent} onBone={onBone} />
      ) : null}
      {parts === undefined || onBindPart === undefined ? null : (
        <PartBinds parts={parts} bone={bone} path={path} onBindPart={onBindPart} />
      )}
    </>
  );
}
