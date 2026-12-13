// 点状态 / 权重 / 拆出面 / 删除：P2 从 `PartBox.tsx` 切出。
//
// 「点状态」两行：上面是拓扑（点 / 面 / 线），下面是权重（draw 的单骨 / 混合 / 无权重）。
import { Field } from '../../components/atoms/Field.tsx';
import { weightStatusOf } from '../../../runtime/interpreters/fig-weight.ts';
import type { PartWeightState } from '../../../runtime/interpreters/fig-weight.ts';
import type { FigProto } from '../../../contract/fig-types.ts';
import type { PartPaint } from './part-box-model.ts';

const WEIGHT_LABEL: Readonly<Record<PartWeightState, string>> = {
  none: '无权重（不跟姿态）',
  one: '单骨',
  multi: '混合',
};

export function PartPointFields({
  proto,
  part,
  paint,
  facePick,
  onSplitFacePick,
  onDelete,
  deleteAction,
}: {
  readonly proto: FigProto;
  readonly part: string;
  readonly paint: PartPaint;
  readonly facePick: string | null;
  readonly onSplitFacePick?: (part: string) => void;
  readonly onDelete: (part: string) => void;
  readonly deleteAction?: { readonly enabled: boolean; readonly reason: string };
}) {
  const { shape, faceCount } = paint;
  if (shape === null) return null;
  return (
    <>
      <Field label="点状态">
        <span className="muted" data-testid="part-point-status">
          {shape.points?.length ?? 0} 点 · {faceCount} 面 · {shape.wires?.length ?? 0} 线
        </span>
      </Field>
      <Field label="权重">
        <span className="muted" data-testid="part-weight-status">
          {WEIGHT_LABEL[weightStatusOf(proto, part)]}
        </span>
      </Field>
      {faceCount < 2 ? null : (
        <button
          type="button"
          data-testid="part-face-split"
          style={{ width: '100%', marginTop: 6 }}
          title="在这块实例上点一个面，它会被拆出新部件（Esc 取消）。要整件复制用「复制部件」"
          onClick={() => onSplitFacePick?.(part)}
        >
          {facePick === part ? '点一个面…（Esc 取消）' : '拆出面…'}
        </button>
      )}
      <button
        type="button"
        data-testid="part-delete"
        style={{ width: '100%', marginTop: 6 }}
        disabled={deleteAction?.enabled === false}
        title={deleteAction?.reason || '删除选中实例'}
        onClick={() => onDelete(part)}
      >
        删除选中实例
      </button>
    </>
  );
}
