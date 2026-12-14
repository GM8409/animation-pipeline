// 段条：intro / body / outro 一条条横着排，点哪段就跳到哪段的头。
//
// 为什么要有它：时间轴坞只画"当前这一段"，而 `t` 是整部片的世界时刻。没有段条时，
// 想去 outro 只能按空格看它自己流过去——手测时最烦的就是这个。
// 只读：它不发命令之外的东西，点击交 `onPick(span)` 出去（由坞换成一次 `seek`）。
import type { ClipSpan } from '../spans.ts';

export interface ClipBarProps {
  readonly spans: readonly ClipSpan[];
  /** 当前落在哪一段（`clipAt` 给的 clip.id）。 */
  readonly currentId: string;
  readonly onPick: (span: ClipSpan) => void;
}

const label = (duration: number): string => `${Number(duration.toFixed(2))}s`;

export function ClipBar({ spans, currentId, onPick }: ClipBarProps) {
  if (spans.length < 2) return null;
  return (
    <div className="clip-bar" data-testid="clip-bar" style={{ display: 'flex', gap: 4, alignItems: 'center', marginBottom: 4 }}>
      {spans.map((span) => (
        <button
          key={span.id}
          type="button"
          data-testid={`clip-chip-${span.id}`}
          data-current={span.id === currentId ? '1' : '0'}
          title={`${span.id}：${span.start.toFixed(2)}s 起，长 ${label(span.duration)}`}
          onClick={() => onPick(span)}
          style={{
            background: span.id === currentId ? '#2f2f3a' : 'transparent',
            color: 'inherit',
            border: '1px solid #33333d',
            borderRadius: 4,
            padding: '1px 6px',
            fontSize: 11,
            cursor: 'pointer',
          }}
        >
          {span.id} <span style={{ color: '#8a8a96' }}>{label(span.duration)}</span>
        </button>
      ))}
    </div>
  );
}
