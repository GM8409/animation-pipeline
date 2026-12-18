// 剪辑页的左侧副栏（照绘画台 `PaintSide` / draw `aside.side.left`）：
// 外框 `.side.left` + `.panel-body` 内容 + `.panel-foot`（提示 + 「收起 ‹」）。
//
// 双层侧栏：竖条 `Rail` 管开哪一栏，这里铺开那一栏的内容；收起后由外层
// `.leftdock.panel-closed` 藏掉（主竖条仍在），点竖条上的「段 / 素材」再展开。
import type { ComponentProps } from 'react';
import { SidePanel } from '@app/SidePanel.tsx';

/** 底栏那句提示照 draw 的 `SIDE_NOTE` 口径：一句说清这栏怎么用。 */
const SIDE_NOTE = {
  projects: '点段名 = 把播放头跳到这段开头',
  layers: '点实例选中；点 ＋ 在本段造实例',
} as const;

export interface ClipSideProps extends ComponentProps<typeof SidePanel> {
  readonly onCollapse: () => void;
}

export function ClipSide({ onCollapse, ...side }: ClipSideProps) {
  return (
    <aside className="side left" aria-label={side.view === 'projects' ? '段' : '素材'} data-testid="clip-side" data-view={side.view}>
      <div className="panel-body">
        <SidePanel {...side} />
      </div>
      <div className="panel-foot">
        <span className="panel-foot-note">{SIDE_NOTE[side.view]}</span>
        <button type="button" className="panel-collapse" data-testid="clip-side-collapse" title="收起左栏" onClick={onCollapse}>
          收起 <span aria-hidden="true">‹</span>
        </button>
      </div>
    </aside>
  );
}