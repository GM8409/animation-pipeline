// 侧栏里那一块"段"：列表 + 末尾的「＋ 段」。
//
// 从 `SidePanel` 抽出来（2026-12-16）：那个文件是 101 行的冻结档，只许降不许涨；
// 而"加一段 / 删一段"是段表自己的事，跟"侧栏显示哪个视图"没关系。
//
// 起点在本地累加：段条的宽度与"点名字跳到第几秒"用的是同一个数，两处各算一次迟早差一拍。
import type { Clip } from '../../../contract/schema/clip.ts';
import { tailIdsOf } from '../../../runtime/carry.ts';
import { useCarry } from '../hooks/useCarry.ts';
import { SegmentRow } from './SegmentRow.tsx';

/** 勾"接上一段"时写进 `entry` 的名单（上一段收尾那一刻在场的人）。 */
const carryNamesOf = (clips: readonly Clip[], index: number): string[] => (index <= 0 ? [] : tailIdsOf(clips, index - 1));

export interface SegmentListProps {
  readonly clips: readonly Clip[];
  readonly onJump: (start: number) => void;
  readonly onDuration?: (clipId: string, duration: number) => void;
  readonly onAdd?: () => void;
  readonly onRemove?: (clipId: string) => void;
  /** 只有一段时不能删：删空了工程就播不出东西（`dropSegment` 也会挡，这里是提前变灰）。 */
  readonly canRemove: boolean;
  readonly busy?: boolean;
  /** 改某一段的 `entry`（"接上一段"开关）。不给就不显示那个开关。 */
  readonly onCarry?: (clipId: string, entry: readonly string[]) => void;
}

export function SegmentList({ clips, onJump, onDuration, onAdd, onRemove, canRemove, busy = false, onCarry }: SegmentListProps) {
  // 默认走自己的写盘钩子：段表是侧栏里的一块，不该为了一个开关再往 `SidePanel`
  // （101 行冻结档）上加一条透传参数。
  const carry = useCarry();
  const put = onCarry ?? ((clipId: string, entry: readonly string[]) => void carry.set(clipId, entry));
  let start = 0;
  return (
    <>
      <ul style={{ listStyle: 'none', padding: 0, margin: 0 }} data-testid="segment-list" data-count={clips.length}>
        {clips.map((clip, index) => {
          const at = start;
          start += clip.duration;
          const names = carryNamesOf(clips, index);
          return (
            <SegmentRow
              key={clip.id}
              id={clip.id}
              duration={clip.duration}
              onJump={() => onJump(at)}
              onDuration={onDuration === undefined ? undefined : (next) => onDuration(clip.id, next)}
              onDelete={onRemove === undefined || !canRemove ? undefined : () => onRemove(clip.id)}
              carry={
                index === 0
                  ? undefined
                  : {
                      on: clip.entry.length > 0,
                      count: names.length,
                      onChange: (on) => put(clip.id, on ? names : []),
                    }
              }
            />
          );
        })}
      </ul>
      {onAdd === undefined ? null : (
        <p style={{ margin: '4px 0 0' }}>
          <button type="button" data-testid="add-segment" disabled={busy} onClick={onAdd} style={{ background: '#1e1e26', color: 'inherit', border: '1px solid #2c2c36', borderRadius: 4, cursor: busy ? 'wait' : 'pointer' }}>
            ＋ 段
          </button>{' '}
          <span className="muted">接到末尾 · 3s</span>
        </p>
      )}
    </>
  );
}