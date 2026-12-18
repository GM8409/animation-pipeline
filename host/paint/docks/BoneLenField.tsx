// 骨长格：数值 + ＋子骨 + 删骨，三件都在 `Field` 一行里（拿得到原型才给）。
//
// 删骨（B8d4，draw 的 `deleteBone`）：画在"子骨"旁边，因为它被拒的理由正是"还有子骨"。
// 骨上的部件解绑成无骨（几何停在原位，靠 `part.rot` 保住朝向），不再跟任何骨动。
import type { BoneEdit } from '../../../runtime/bones.ts';
import { DockActions } from '../../components/dock/DockActions.tsx';
import type { DockAction } from '../../components/dock/DockActions.tsx';
import { Field } from '../../components/ui/Field.tsx';
import { NumberField } from '../../components/ui/NumberField.tsx';

export interface BoneLenFieldProps {
  readonly bone: string;
  readonly path: string;
  readonly len: number;
  readonly onBone: (path: string, change: BoneEdit) => void;
}

export interface BoneActionsProps {
  readonly bone: string;
  readonly path: string;
  readonly onBone: (path: string, change: BoneEdit) => void;
  readonly onDeleteBone?: (path: string, bone: string) => void;
  readonly addChildAction?: { readonly enabled: boolean; readonly reason: string };
  readonly deleteBoneAction?: { readonly enabled: boolean; readonly reason: string };
}

export function BoneLenField({ bone, path, len, onBone }: BoneLenFieldProps) {
  return (
    <Field label="骨长">
      <NumberField
        label={`${bone} 骨长`}
        testId={`len-${bone}`}
        value={len}
        step={5}
        min={0}
        onCommit={(next) => onBone(path, { k: 'len', bone, len: next })}
      />
    </Field>
  );
}

export function BoneActions({ bone, path, onBone, onDeleteBone, addChildAction, deleteBoneAction }: BoneActionsProps) {
  const actions: DockAction[] = [{
    id: `add-${bone}`,
    label: '＋ 子骨',
    testId: `add-bone-${bone}`,
    enabled: addChildAction?.enabled !== false,
    reason: addChildAction?.reason,
    title: `在 ${bone} 的末端加一根子骨（长度按前面几节骨长平均推荐）`,
    onClick: () => onBone(path, { k: 'add', parent: bone }),
  }];
  if (onDeleteBone !== undefined) {
    actions.push({
      id: `delete-${bone}`,
      label: '删骨',
      testId: `delete-bone-${bone}`,
      enabled: deleteBoneAction?.enabled !== false,
      reason: deleteBoneAction?.reason,
      title: `删掉 ${bone}：有子骨会被拒；骨上的部件解绑成无骨（位置不动）、绑在它上面的实例自动解绑`,
      onClick: () => onDeleteBone(path, bone),
    });
  }
  return (
    <DockActions
      testIdPrefix={`paint-bone-actions-${bone}`}
      groups={[{ id: 'bone', actions }]}
    />
  );
}
