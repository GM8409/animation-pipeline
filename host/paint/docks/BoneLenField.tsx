// 骨长格：数值 + ＋子骨 + 删骨，三件都在 `Field` 一行里（拿得到原型才给）。
//
// 删骨（B8d4，draw 的 `deleteBone`）：画在"子骨"旁边，因为它被拒的理由正是"还有子骨"。
// 骨上的部件解绑成无骨（几何停在原位，靠 `part.rot` 保住朝向），不再跟任何骨动。
import type { BoneEdit } from '../../../runtime/bones.ts';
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
  return (
    <>
      {/* 按钮不能塞在 `.row` 里：draw 的 `.row` 只装控件，按钮皮肤来自 `.btns button`。 */}
      <div className="btns">
        <button
          type="button"
          data-testid={`add-bone-${bone}`}
          disabled={addChildAction?.enabled === false}
          title={addChildAction?.reason || `在 ${bone} 的末端加一根子骨（默认 60）`}
          onClick={() => onBone(path, { k: 'add', parent: bone })}
        >
          ＋ 子骨
        </button>
        {onDeleteBone === undefined ? null : (
          <button
            type="button"
            data-testid={`delete-bone-${bone}`}
            disabled={deleteBoneAction?.enabled === false}
            title={deleteBoneAction?.reason || `删掉 ${bone}：有子骨会被拒；骨上的部件解绑成无骨（位置不动）、绑在它上面的实例自动解绑`}
            onClick={() => onDeleteBone(path, bone)}
          >
            删骨
          </button>
        )}
      </div>
    </>
  );
}
