// 图层面板最顶上的「骨架」合成行（draw `view/layers.js:21-33` 的 `.lyr.lyr-skel`）：
// 骨架数据不在 layers 数组里，但图层管理里要能看得见、能管理——
//   · 永远排在图层列表第一位（最高层），不参与图层拖拽排序（不是 `.lyr:not(.lyr-skel)` 的可拖行）
//   · 点名/整行 = 选中骨架根骨（draw `setBoneSelection(root.id)`，骨树变换作用域回到根后的整棵树）
//   · 眼睛按钮 = 骨架显隐（draw `sk.visible`），不触发选骨
//   · 尾数 = 骨的数量
// 没有骨时整行不渲染（由 PaintLayers 用 `skeletonRowShown` 判定）。
import { DrawIcon } from './LayerRow.tsx';

export function SkeletonLayerRow(props: {
  readonly count: number;
  readonly visible: boolean;
  /** 当前有骨被选中：行加 `.on` 高亮。 */
  readonly on: boolean;
  readonly onPick: () => void;
  readonly onToggleVisible: () => void;
}) {
  return (
    <li
      data-testid="paint-layer-skeleton"
      data-on={props.on ? '1' : '0'}
      data-visible={props.visible ? '1' : '0'}
      data-bones={props.count}
    >
      <div
        className={props.on ? 'lyr lyr-skel on' : 'lyr lyr-skel'}
        onClick={props.onPick}
        title="骨架：点击选中根骨；眼睛按钮显示 / 隐藏骨架"
      >
        <span className="sind" aria-hidden="true" />
        <span className="lyico" aria-hidden="true">
          <DrawIcon name="layers" size={12} />
        </span>
        <span className="nm">骨架</span>
        <span className="cnt" title="骨的数量">{props.count}</span>
        <button
          type="button"
          className={props.visible ? 'lye' : 'lye off'}
          data-testid="paint-layer-skeleton-eye"
          title={props.visible ? '隐藏骨架' : '显示骨架'}
          aria-pressed={props.visible}
          onClick={(event) => {
            event.stopPropagation();
            props.onToggleVisible();
          }}
        >
          <DrawIcon name={props.visible ? 'eye' : 'eyeOff'} size={13} />
        </button>
      </div>
    </li>
  );
}