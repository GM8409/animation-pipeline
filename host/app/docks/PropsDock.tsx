// B3c · 属性坞：选中实例的行为块，逐个改 `at` / `dur`
//
// **组件不发请求、不读 store**：它拿到"这个实例有哪些行为"，改完通过 `onEdit` 交出去。
// 写盘是 `commit.ts` 的事。这样 happy-dom 里就能验"改了值会派出什么"，
// 不必在测试里造一个假 writer 去简化 writer 的行为（todo-4 阶段三第 1 问）。
import type { Clip } from '../../../contract/schema/clip.ts';
import { Empty } from '../../components/atoms/Empty.tsx';
import { Field } from '../../components/atoms/Field.tsx';
import { NumberInput } from '../../components/atoms/NumberInput.tsx';
import type { TimePatch } from '../patch.ts';

export interface PropsDockProps {
  readonly clip: Clip | null;
  readonly instanceId: string | null;
  readonly onEdit: (clipId: string, bid: string, patch: TimePatch) => void;
  /** 删掉这个实例（它的全部行为）。不传就不显示按钮（选中的实例不在本段时也没得删）。 */
  readonly onDelete?: (id: string) => void;
  /** 上一次落盘的结果：成功给 ms，失败给原话。坞只显示，不解释。 */
  readonly status?: string;
}

export function PropsDock({ clip, instanceId, onEdit, onDelete, status }: PropsDockProps) {
  if (clip === null || instanceId === null) {
    return <Empty>点画布上的实例，这里会列出它的行为块。</Empty>;
  }
  const behaviors = clip.behaviors.filter((behavior) => behavior.id === instanceId);
  if (behaviors.length === 0) {
    return <Empty>“{instanceId}” 这一段里没有行为块：它可能是 carry 进来的（B8）。</Empty>;
  }

  return (
    <div data-testid="props-dock" data-instance={instanceId} data-count={behaviors.length}>
      {onDelete === undefined ? null : (
        <div style={{ paddingBottom: 4 }} data-testid="instance-actions">
          <button type="button" data-testid="delete-instance" onClick={() => onDelete(instanceId)}>
            删除实例
          </button>
        </div>
      )}
      {behaviors.map((behavior) => (
        <div key={behavior.bid} data-bid={behavior.bid} style={{ borderTop: '1px solid #1d1d24', padding: '4px 0' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: '#8a8a96' }}>
            <span>{behavior.action}</span>
            <span>{behavior.bid}</span>
          </div>
          <Field label="at">
            <NumberInput
              label={`${behavior.bid} at`}
              testId={`at-${behavior.bid}`}
              value={behavior.at}
              min={0}
              onCommit={(at) => onEdit(clip.id, behavior.bid, { at })}
            />
          </Field>
          <Field label="dur">
            <NumberInput
              label={`${behavior.bid} dur`}
              testId={`dur-${behavior.bid}`}
              value={behavior.dur}
              min={0.01}
              onCommit={(dur) => onEdit(clip.id, behavior.bid, { dur })}
            />
          </Field>
        </div>
      ))}
      {status === undefined ? null : (
        <p data-testid="props-status" style={{ color: '#6f6f7a', marginTop: 6 }}>
          {status}
        </p>
      )}
    </div>
  );
}
