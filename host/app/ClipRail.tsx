// 剪辑页竖条的接线：把 Editor 里那组回调收进一个小零件，Editor 函数体才不顶 80 行硬线。
import { Rail, type SideView } from './Rail.tsx';
import { clearRoot } from '../open-project.ts';
import { sceneStore } from '../scene-store.ts';
import { gotoPaint } from '../nav.ts';
import { protoOfSelection } from '../lookup.ts';
import type { useStage } from './hooks/useStage.ts';

export interface ClipRailProps {
  readonly view: SideView;
  /** 左侧副栏是否展开（高亮哪一格）。 */
  readonly open: boolean;
  /** 主竖条是否收成 52px 图标条。 */
  readonly mini: boolean;
  readonly count: number;
  readonly t: number;
  readonly selectedId: string | null;
  readonly stage: ReturnType<typeof useStage>;
  readonly onView: (next: SideView) => void;
  readonly onToggle: () => void;
}

export function ClipRail({ view, open, mini, count, t, selectedId, stage, onView, onToggle }: ClipRailProps) {
  return (
    <Rail
      view={view}
      onView={onView}
      onOpen={() => {
        clearRoot();
        sceneStore.set((prev) => ({ ...prev, root: null }));
      }}
      onPaint={() => gotoPaint(t, selectedId, protoOfSelection(stage, t, selectedId))}
      onToggle={onToggle}
      open={!mini}
      mini={mini}
      panelOpen={open}
      count={count}
    />
  );
}