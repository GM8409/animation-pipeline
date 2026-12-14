// 侧栏里的一行"段"：点名字跳过去、右边那个数是段长（可直接改）。
//
// 为什么单拎一个文件：`SidePanel.tsx` 的 `map` 里已经有四行 JSX，再加一个受控输入会把
// 那个函数推过 80 行的门禁；而"段长怎么提交"本来就该跟"段行长什么样"放一起。
//
// 提交用**失焦 + 回车**，不是每敲一个数字就写盘：3 → 30 中间那一下会把段拉成 30 秒，
// 所有块被甩到前面去（`setClipDuration` 拉长虽然不动块，但撤销栈会多一层没意义的步）。
import { useRef } from 'react';
import { MIN_CLIP } from '../patch-duration.ts';

export interface SegmentRowProps {
  readonly id: string;
  readonly duration: number;
  readonly onJump: () => void;
  readonly onDuration?: (duration: number) => void;
  /** 删这一段（只摘登记，文件留在磁盘）。不给就不显示删除按钮（绘画台没有段）。 */
  readonly onDelete?: () => void;
}

export function SegmentRow({ id, duration, onJump, onDuration, onDelete }: SegmentRowProps) {
  const draft = useRef<string | null>(null);
  const commit = (input: HTMLInputElement): void => {
    const raw = draft.current;
    draft.current = null;
    if (raw === null) return;
    const parsed = Number(raw.trim());
    // 太短 / 非法 / 没变：都就地回填，不发给写盘——不然 input 里留着一个"看起来生效了"的数。
    // 下界与 `patch-duration.MIN_CLIP` 是同一个数（这里只是提前挡一道，避免白跑一次 `/op`）。
    if (!Number.isFinite(parsed) || parsed < MIN_CLIP || parsed === duration) {
      input.value = String(duration);
      return;
    }
    onDuration?.(parsed);
  };

  return (
    <li data-testid={`segment-${id}`}>
      <button type="button" onClick={onJump}>
        {id}
      </button>{' '}
      {onDuration === undefined ? (
        <span className="muted">{duration}s</span>
      ) : (
        <input
          key={`${id}:${duration}`}
          type="number"
          inputMode="decimal"
          step="0.1"
          min="0.2"
          aria-label={`${id} 段长`}
          data-testid={`duration-${id}`}
          title="段长（秒）：改小会把越界的块夹到段尾"
          defaultValue={String(duration)}
          style={{ width: 58, background: '#16161c', color: 'inherit', border: '1px solid #2c2c36', borderRadius: 4, padding: '0 4px' }}
          onChange={(event) => {
            draft.current = event.target.value;
          }}
          onBlur={(event) => commit(event.currentTarget)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              commit(event.currentTarget);
              event.currentTarget.blur();
            }
            if (event.key === 'Escape') {
              draft.current = null;
              event.currentTarget.value = String(duration);
            }
          }}
        />
      )}
      <span className="muted">s</span>
      {onDelete === undefined ? null : (
        <button
          type="button"
          data-testid={`del-segment-${id}`}
          title="删掉这一段（文件留在磁盘，Ctrl+Z 可还原登记）"
          onClick={onDelete}
          style={{ marginLeft: 6, background: 'transparent', border: '1px solid #2c2c36', borderRadius: 4, color: '#c8c8d0', cursor: 'pointer', padding: '0 5px' }}
        >
          ×
        </button>
      )}
    </li>
  );
}