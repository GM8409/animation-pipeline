// 显示 / 视图坞：draw 的 `dock-view`（其他图层、坐标轴、网格、实色预览）。
//
// 这四项是"人此刻怎么看"，不进 proto、不进 clip。其他图层关掉后画布只画当前层并只命中当前层。
import { DockFrame } from '../../components/dock/DockFrame.tsx';

export type PaintShow = {
  readonly grid: boolean;
  readonly axes: boolean;
  readonly others: boolean;
  readonly solid: boolean;
  /** 摄像机幕布：勾上后，只有选中摄像机时才压暗框外。 */
  readonly cameraMask: boolean;
};

export function ViewDock({
  show,
  onShow,
  camera = false,
}: {
  readonly show: PaintShow;
  readonly onShow: (next: PaintShow) => void;
  /** 保留给调用方兼容；实色预览在编辑态也可勾选（draw 同口径）。 */
  readonly edit?: boolean;
  /** 剪辑区才挂摄像机幕布选项（素材台面没有摄像机）。 */
  readonly camera?: boolean;
}) {
  return (
    <DockFrame id="view" title="显示 / 视图">
      {/* 勾选照 draw 的 `.row`：一行一项，check + 字，不做多列网格 */}
      <label className="row">
        <input type="checkbox" data-testid="paint-show-others" checked={show.others} title="关掉后只显示当前图层（其余图层既看不见也点不到）" onChange={() => onShow({ ...show, others: !show.others })} />
        <span>其他图层</span>
      </label>
      <label className="row">
        <input type="checkbox" data-testid="paint-show-axes" checked={show.axes} onChange={() => onShow({ ...show, axes: !show.axes })} />
        <span>坐标轴</span>
      </label>
      <label className="row">
        <input type="checkbox" data-testid="paint-show-grid" checked={show.grid} onChange={() => onShow({ ...show, grid: !show.grid })} />
        <span>网格</span>
      </label>
      {camera ? (
        <label className="row">
          <input
            type="checkbox"
            data-testid="paint-show-camera-mask"
            checked={show.cameraMask}
            onChange={() => onShow({ ...show, cameraMask: !show.cameraMask })}
          />
          <span style={{ width: 'auto', whiteSpace: 'nowrap' }}>摄像机幕布</span>
        </label>
      ) : null}
      <label className="row">
        <input
          type="checkbox"
          data-testid="paint-show-solid"
          checked={show.solid}
          title="实色预览：全部实例满不透明"
          onChange={() => onShow({ ...show, solid: !show.solid })}
        />
        <span>实色预览</span>
      </label>
    </DockFrame>
  );
}
