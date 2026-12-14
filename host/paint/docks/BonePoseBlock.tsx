// 单根姿态块（剪辑侧）：这一段有没有 `pose:<骨>`，有就给 deg 输入 + 行为区间，没有给一句说明。
//
// `clip === null`：这份面板画在**素材**那一侧（绘画台），素材里没有姿态这回事，
// 所以不出现"这一段没有 pose 行为"的提示——那句话是给剪辑页说的。
import type { Clip } from '../../../contract/schema/clip.ts';
import type { BehaviorPatch } from '../../app/patch.ts';
import { Field } from '../../components/atoms/Field.tsx';
import { NumberInput } from '../../components/atoms/NumberInput.tsx';
import { poseActionOf } from './bone-panel-model.ts';

export interface BonePoseBlockProps {
  readonly clip: Clip | null;
  readonly bone: string;
  readonly behavior: Clip['behaviors'][number] | undefined;
  readonly deg: number;
  readonly onEdit: (clipId: string, bid: string, patch: BehaviorPatch) => void;
}

export function BonePoseBlock({ clip, bone, behavior, deg, onEdit }: BonePoseBlockProps) {
  const action = poseActionOf(bone);
  if (clip === null) return null;
  if (behavior === undefined) {
    return (
      <p style={{ color: '#6f6f7a', margin: '4px 0' }}>这一段没有 “{action}” 行为：骨选中了，但没人给它姿态。</p>
    );
  }
  return (
    <>
      <Field label="deg">
        <NumberInput
          label={`${bone} deg`}
          testId={`deg-${bone}`}
          value={deg}
          step={1}
          onCommit={(next) => onEdit(clip.id, behavior.bid, { params: { deg: next } })}
        />
      </Field>
      <p style={{ color: '#6f6f7a', margin: '4px 0' }}>
        {behavior.bid} · {behavior.at}s → {behavior.at + behavior.dur}s
      </p>
    </>
  );
}
