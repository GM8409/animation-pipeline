// 点状态 / 权重 / 拆出面 / 删除：P2 从 `PartBox.tsx` 切出。
//
// 「点状态」两行：上面是拓扑（点 / 面 / 线），下面是权重（draw 的单骨 / 混合 / 无权重）。
import { Field } from '../../components/ui/Field.tsx';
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
  const wts = proto.parts.find((item) => item.id === part)?.wts;
  let one = 0;
  let multi = 0;
  let off = 0;
  for (const ws of wts ?? []) {
    if (ws == null) off += 1;
    else if (ws.length > 1) multi += 1;
    else one += 1;
  }
  const weightState = weightStatusOf(proto, part);
  return (
    <>
      {/* 只读值用 `b`：draw 的字段行就是 `<span>标签</span><b>值</b>`（如 `#selCount`）。
          套 `<span class="note">` 会被 `.row span{width:52px}` 压成两行。 */}
      <Field label="点状态">
        <b data-testid="part-point-status">
          {shape.points?.length ?? 0} 点 · {faceCount} 面 · {shape.wires?.length ?? 0} 线
        </b>
      </Field>
      <Field label="权重">
        <b data-testid="part-weight-status">
          {WEIGHT_LABEL[weightState]}
          {wts === undefined ? null : ` · 单骨 ${one} / 多骨 ${multi} / 空 ${off}`}
        </b>
      </Field>
      {/* 两颗「整行大按钮」压成一行小字钮，靠右放：
          整宽实心钮在右栏属于导航级动作，而这两颗都是「改这块」的局部动作。 */}
      <div className="btns">
        {faceCount < 2 ? null : (
          <button
            type="button"
           
            data-testid="part-face-split"
            title="在这块实例上点一个面，它会被拆出新部件（Esc 取消）。要整件复制用「复制部件」"
            onClick={() => onSplitFacePick?.(part)}
          >
            {facePick === part ? '点一个面…（Esc 取消）' : '拆出面…'}
          </button>
        )}
        <button
          type="button"
         
          data-testid="part-delete"
          disabled={deleteAction?.enabled === false}
          title={deleteAction?.reason || '删除选中实例'}
          onClick={() => onDelete(part)}
        >
          删除实例
        </button>
      </div>
    </>
  );
}
