// 绘画台的左侧副栏：外框照 draw 的 `aside.side.left`（`.panel-body` 内滚动），
// 视图只有两个：素材清单 / 图层管理器（素材内部的部件树）。
//
// 工程不在这里：整个 app 不列工程，新建 / 打开都在竖条上，工程只以文件夹形式出现。
//
// 收起照 draw：底栏 `.panel-foot` 里一颗「收起 ‹」，收放由外层 `.leftdock.panel-closed` 决定
// （滑到主侧栏底下 + 让出宽度），这一层不再自己 `hidden`。
import { PaintLayers } from './PaintLayers.tsx';
import { PaintAssets } from './PaintAssets.tsx';
import { PaintClips } from './PaintClips.tsx';
import { assetsOf, layersOf } from './paint-side-model.ts';
import type { PaintSideProps } from './paint-side-model.ts';

/** 底栏那句话照 draw 的 `SIDE_NOTE`：说清这一栏的常用手法，不用长句。 */
const SIDE_NOTE = {
  assets: '双击名字改名；点一行选中，再在画布上调',
  layers: '拖动排序；整层不透明度在下面',
  clips: '点一行进入片段；片段里可导入工程素材',
} as const;

export function PaintSide(props: PaintSideProps) {
  const assets = assetsOf(props);
  return (
    <aside className="side left" data-testid="paint-side" data-view={props.view}>
      <div className="panel-body">
        {props.view === 'assets' ? <PaintAssets {...assets} /> : null}
        {props.view === 'layers' ? <PaintLayers {...layersOf(props)} /> : null}
        {props.view === 'clips' ? (
          <PaintClips
            state={props.state}
            currentClipId={props.currentClipId}
            enteredClipId={props.enteredClipId}
            onPickClip={props.onPickClip}
            onEnterClip={props.onEnterClip}
            onExitClip={props.onExitClip}
            selectedInstanceId={props.selectedInstanceId}
            onSelectInstance={props.onSelectInstance}
            onClearInstance={props.onClearInstance}
          />
        ) : null}
      </div>
      <div className="panel-foot">
        <span className="panel-foot-note">{SIDE_NOTE[props.view]}</span>
        <button type="button" className="panel-collapse" data-testid="paint-side-collapse" title="收起左栏（Ctrl+B）" onClick={props.onCollapse}>
          收起 <span aria-hidden="true">‹</span>
        </button>
      </div>
    </aside>
  );
}