// 字幕块的面板（检查器的第四态：选中一条字幕块）
//
// 为什么单独一个文件：`Inspector.tsx` 已经 245 行（上限 400，但函数 80 的门禁盯着 `Inspector`
// 那个函数），而字幕面板的控件与行为块面板完全不同（文本框 + at/dur + 删除，没有 params）。
//
// 文本用**受控草稿 + 失焦提交**：每敲一个字就写一次盘的话，一句话要写二十次 `/op`，
// 撤销栈会被打字塞满（与 `MaybeNumber` 同一条理由，那头注释里有完整因果）。
import { useRef } from 'react';
import type { TextBlock } from '../../../contract/schema/channel.ts';
import { Field } from '../../components/ui/Field.tsx';
import { NumberField } from '../../components/ui/NumberField.tsx';
import { SubStyleFields } from './SubStyleFields.tsx';
import type { SubPatch } from '../patch-subs.ts';

export interface SubPanelProps {
  readonly block: TextBlock;
  readonly onPatch: (patch: SubPatch) => void;
  readonly onRemove?: (bid: string) => void;
  readonly status?: string;
  /** 播放头在本段内的时刻：落在块的区间里就显示"在播"。 */
  readonly at?: number;
}

export function SubPanel({ block, onPatch, onRemove, status, at }: SubPanelProps) {
  const live = at !== undefined && at >= block.at - 1e-9 && at < block.at + block.dur - 1e-9;
  const draft = useRef<string | null>(null);
  const commitText = (): void => {
    const raw = draft.current;
    draft.current = null;
    if (raw === null || raw === block.text) return;
    onPatch({ text: raw });
  };

  return (
    <div data-testid="sub-panel" data-bid={block.bid} data-live={live ? '1' : '0'}>
      <div className="row">
        <strong data-testid="inspector-title">
          字幕 <span className="muted">· {block.bid}</span>
          {live ? <span style={{ color: 'var(--warn)' }}> · 在播</span> : null}
        </strong>
        {onRemove === undefined ? null : (
          <button type="button" className="btn btn--danger btn--sm" data-testid={`del-sub-${block.bid}`} onClick={() => onRemove(block.bid)}>
            删除
          </button>
        )}
      </div>
      <Field label="文字">
        <textarea
          key={`${block.bid}:${block.text}`}
          className="ta"
          data-testid={`sub-text-${block.bid}`}
          aria-label="字幕文字"
          rows={2}
          defaultValue={block.text}
          onChange={(event) => {
            draft.current = event.target.value;
          }}
          onBlur={commitText}
          onKeyDown={(event) => {
            // 回车提交、Shift+回车换行：字幕基本是一行，换行是少数情况。
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              commitText();
              event.currentTarget.blur();
            }
            if (event.key === 'Escape') {
              draft.current = null;
              event.currentTarget.value = block.text;
            }
          }}
        />
      </Field>
      <Field label="at">
        <NumberField label={`${block.bid} at`} testId={`sub-at-${block.bid}`} value={block.at} min={0} onCommit={(at) => onPatch({ at })} />
      </Field>
      <Field label="dur">
        <NumberField label={`${block.bid} dur`} testId={`sub-dur-${block.bid}`} value={block.dur} min={0.05} onCommit={(dur) => onPatch({ dur })} />
      </Field>
      <SubStyleFields block={block} onPatch={onPatch} />
      <p className="note">改文字按回车或点空白处生效（不会每敲一个字写一次盘）。</p>
      {status === undefined ? null : (
        <p data-testid="props-status" className="note mt-6">
          {status}
        </p>
      )}
    </div>
  );
}