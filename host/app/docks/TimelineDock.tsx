// B3c · 时间轴坞：一段的刻度 + 选中实例的行为块（arch-4 G8：一实例一轨）
//
// 两个组件都是零状态的（`Scale` / `BehaviorTrack`），所以这里也不需要状态：
// 拖右端算出 `dur` 就交给 `onEdit`，数据换了之后由外面重新渲染。
// 拖拽期间**不重渲染**（块宽度由 CSS 决定，命令一条条发），松手之后 `onEdit` 才落盘。
import type { Clip } from '../../../contract/schema/clip.ts';
import type { Secs } from '../../../contract/types.ts';
import { Empty } from '../../components/atoms/Empty.tsx';
import { Scale } from '../../components/widgets/Scale.tsx';
import { BehaviorTrack } from '../../components/widgets/BehaviorTrack.tsx';
import type { BehaviorPatch } from '../patch.ts';

export interface TimelineDockProps {
  readonly clip: Clip | null;
  readonly instanceId: string | null;
  readonly beats: readonly { at: Secs; intent?: string }[];
  readonly pxPerSec?: number;
  readonly onEdit: (clipId: string, bid: string, patch: BehaviorPatch) => void;
}

export function TimelineDock({ clip, instanceId, beats, pxPerSec = 120, onEdit }: TimelineDockProps) {
  if (clip === null) return <Empty>还没有读到段。</Empty>;
  if (instanceId === null) return <Empty>点画布上的实例，这里显示它的行为轨。</Empty>;

  const behaviors = clip.behaviors.filter((behavior) => behavior.id === instanceId);
  if (behaviors.length === 0) return <Empty>“{instanceId}” 在这一段里没有行为块。</Empty>;

  return (
    <div data-testid="timeline-dock" data-instance={instanceId}>
      <Scale duration={clip.duration} step={0.5} pxPerSec={pxPerSec} beats={beats} />
      <div style={{ marginTop: 6 }}>
        <BehaviorTrack
          behaviors={behaviors}
          pxPerSec={pxPerSec}
          onCommand={(command) => onEdit(clip.id, command.bid, { dur: command.dur })}
        />
      </div>
    </div>
  );
}
