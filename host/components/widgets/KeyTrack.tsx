// B4b · 关键帧轨：把 `cam.keys` 的每个 `at` 摆成一条轨道上的块
//
// 位置用百分比而不是像素：轨道宽度随容器变，`pxPerSec` 一旦写死，窗口一缩块就跑到轨外。
// 时间轴（`BehaviorTrack`）走像素是因为它要与刻度对齐；这里只有"什么时候切"，不需要刻度。
import type { Secs } from '../../../contract/types.ts';

export interface KeyTrackProps {
  readonly duration: Secs;
  readonly keys: readonly { readonly at: Secs }[];
  readonly selected: number | null;
  readonly onSelect: (at: number) => void;
  /** 播放头（可缺省：不播时不画）。 */
  readonly t?: number;
}

export function KeyTrack({ duration, keys, selected, onSelect, t }: KeyTrackProps) {
  const span = duration > 0 ? duration : 1;
  return (
    <div
      data-testid="key-track"
      style={{ position: 'relative', height: 34, background: '#12121a', border: '1px solid #24242c', borderRadius: 4 }}
    >
      {keys.map((key) => (
        <button
          key={key.at}
          type="button"
          data-testid="key-mark"
          data-at={key.at}
          onClick={() => onSelect(key.at)}
          title={`${key.at}s`}
          style={{
            position: 'absolute',
            left: `calc(${(key.at / span) * 100}% - 6px)`,
            top: 8,
            width: 12,
            height: 18,
            padding: 0,
            background: key.at === selected ? '#59d0ff' : '#6b7280',
            border: '1px solid #0b0b0f',
            borderRadius: 3,
            cursor: 'pointer',
          }}
        />
      ))}
      {t === undefined ? null : (
        <div
          data-testid="key-playhead"
          style={{ position: 'absolute', left: `${(t / span) * 100}%`, top: 0, bottom: 0, width: 1, background: '#e8e8ef' }}
        />
      )}
    </div>
  );
}
