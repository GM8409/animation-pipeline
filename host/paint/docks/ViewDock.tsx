// 显示 / 视图坞：draw 的 `dock-view`（其他图层、坐标轴、网格、实色预览）。
//
// 这四项是"人此刻怎么看"，不进 proto、不进 clip。当前素材页只有网格与坐标轴有对应；
// 其他图层 / 实色预览还没有消费者，先如实禁用，不摆空开关。
import { DockFrame } from '../../components/dock/DockFrame.tsx';

export type PaintShow = {
  readonly grid: boolean;
  readonly axes: boolean;
  readonly others: boolean;
  readonly solid: boolean;
  /** M3-10 日志：勾上就显示只读日志坞（draw 视图菜单里的「日志」）。 */
  readonly log: boolean;
};

export function ViewDock({
  show,
  onShow,
  edit = false,
}: {
  readonly show: PaintShow;
  readonly onShow: (next: PaintShow) => void;
  /** ⑩ 编辑态强制半透明：实色勾选框禁用（框保留不删）。 */
  readonly edit?: boolean;
}) {
  return (
    <DockFrame id="view" title="显示 / 视图">
      <label className="row" style={{ margin: '2px 0' }}>
        <span className="muted">其他图层</span>
        <input type="checkbox" data-testid="paint-show-others" checked={show.others} disabled title="这份素材还没有图层：不假装有" onChange={() => undefined} />
      </label>
      <label className="row" style={{ margin: '2px 0' }}>
        <span>坐标轴</span>
        <input type="checkbox" data-testid="paint-show-axes" checked={show.axes} onChange={() => onShow({ ...show, axes: !show.axes })} />
      </label>
      <label className="row" style={{ margin: '2px 0' }}>
        <span>网格</span>
        <input type="checkbox" data-testid="paint-show-grid" checked={show.grid} onChange={() => onShow({ ...show, grid: !show.grid })} />
      </label>
      <label className="row" style={{ margin: '2px 0' }}>
        <span>日志</span>
        <input type="checkbox" data-testid="paint-show-log" checked={show.log} onChange={() => onShow({ ...show, log: !show.log })} />
      </label>
      <label className="row" style={{ margin: '2px 0' }}>
        <span>实色预览</span>
        <input
          type="checkbox"
          data-testid="paint-show-solid"
          checked={show.solid}
          disabled={edit}
          title={edit ? '编辑态强制半透明，实色预览不可用' : '实色预览：全部实例满不透明'}
          onChange={() => onShow({ ...show, solid: !show.solid })}
        />
      </label>
    </DockFrame>
  );
}
