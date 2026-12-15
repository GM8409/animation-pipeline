// 父骨下拉（B8d1，draw 的 `#skParent`）：`''` = 回根。候选已剪掉自己与后代，
// 所以选哪个都不会成环；成环只剩"有人绕过程序直接改文件"那一种，由 schema 抛。
import type { BoneEdit } from '../../../runtime/bones.ts';
import { Field } from '../../components/ui/Field.tsx';

export interface BoneParentFieldProps {
  readonly bone: string;
  readonly path: string;
  readonly parent: { readonly parent: string | null; readonly options: readonly string[] };
  readonly onBone: (path: string, change: BoneEdit) => void;
}

export function BoneParentField({ bone, path, parent, onBone }: BoneParentFieldProps) {
  return (
    <Field label="父骨">
      <select
        className="sel"
        data-testid={`parent-${bone}`}
        value={parent.parent ?? ''}
        onChange={(event) => onBone(path, { k: 'parent', bone, parent: event.target.value === '' ? null : event.target.value })}
      >
        {parent.options.map((id) => (
          <option key={id} value={id}>
            {id === '' ? '（根）' : id}
          </option>
        ))}
      </select>
    </Field>
  );
}
