// 单根的原型字段块：静息角（`ang`）与骨名（`name`），都要拿得到原型（`path !== null`）才给。
//
// 两个格的给法不一样：静息角 `null` 与 `undefined` 都算没给；骨名只判 `undefined`
// （`name` 可以显式为 `null`，那是"原型里没写名字"，不是"拿不到原型"）。
import type { BoneEdit } from '../../../runtime/bones.ts';
import { Field } from '../../components/atoms/Field.tsx';
import { NumberInput } from '../../components/atoms/NumberInput.tsx';
import { TextInput } from '../../components/atoms/TextInput.tsx';

export interface BoneIdentityBlockProps {
  readonly bone: string;
  readonly path: string | null;
  readonly restAng?: number | null;
  readonly name?: string | null;
  readonly onBone?: (path: string, change: BoneEdit) => void;
}

export function BoneIdentityBlock({ bone, path, restAng, name, onBone }: BoneIdentityBlockProps) {
  return (
    <>
      {path !== null && restAng !== null && restAng !== undefined && onBone !== undefined ? (
        <Field label="静息角">
          <NumberInput
            label={`${bone} 静息角`}
            testId={`ang-${bone}`}
            value={restAng}
            step={1}
            onCommit={(next) => onBone(path, { k: 'ang', bone, ang: next })}
          />
        </Field>
      ) : null}
      {path !== null && name !== undefined && onBone !== undefined ? (
        <Field label="骨名">
          <TextInput
            value={name}
            label={`${bone} 骨名`}
            testId={`name-${bone}`}
            placeholder="例如 右上臂"
            onCommit={(next) => onBone(path, { k: 'name', bone, name: next })}
          />
        </Field>
      ) : null}
    </>
  );
}
