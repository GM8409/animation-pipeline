// 骨长格：数值 + ＋子骨 + 删骨，三件都在 `Field` 一行里（拿得到原型才给）。
//
// 删骨（B8d4，draw 的 `deleteBone`）：画在"子骨"旁边，因为它被拒的理由正是"还有子骨"。
// 骨上的部件解绑成无骨（几何停在原位，靠 `part.rot` 保住朝向），不再跟任何骨动。
import type { BoneEdit } from '../../../runtime/bones.ts';
import { Field } from '../../components/atoms/Field.tsx';
import { NumberInput } from '../../components/atoms/NumberInput.tsx';

export interface BoneLenFieldProps {
  readonly bone: string;
  readonly path: string;
  readonly len: number;
  readonly onBone: (path: string, change: BoneEdit) => void;
  readonly onDeleteBone?: (path: string, bone: string) => void;
  readonly addChildAction?: { readonly enabled: boolean; readonly reason: string };
  readonly deleteBoneAction?: { readonly enabled: boolean; readonly reason: string };
}

export function BoneLenField({ bone, path, len, onBone, onDeleteBone, addChildAction, deleteBoneAction }: BoneLenFieldProps) {
  return (
    <Field label="骨长">
      <NumberInput
        label={`${bone} 骨长`}
        testId={`len-${bone}`}
        value={len}
        step={5}
        min={0}
        onCommit={(next) => onBone(path, { k: 'len', bone, len: next })}
      />
      <button
        type="button"
        data-testid={`add-bone-${bone}`}
        disabled={addChildAction?.enabled === false}
        title={addChildAction?.reason || `在 ${bone} 的末端加一根子骨（默认 60）`}
        onClick={() => onBone(path, { k: 'add', parent: bone })}
        style={{
          marginLeft: 8,
          background: '#22222b',
          color: 'inherit',
          border: '1px solid #2c2c36',
          borderRadius: 4,
          padding: '1px 8px',
        }}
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
          style={{
            marginLeft: 6,
            background: '#2b1c1c',
            color: 'inherit',
            border: '1px solid #4a2a2a',
            borderRadius: 4,
            padding: '1px 8px',
          }}
        >
          删骨
        </button>
      )}
    </Field>
  );
}
