// 图层工具条：新增 / 复制 / 删除 / 上移 / 下移 / 迁入 / 全隐·全显·全锁·全解（P2 从 `PaintLayers.tsx` 切出）。
//
// 除了「删除」要 confirm，其余都是"把点到的编辑原样交出去"；可用性与原因由 `paintLayerActions` 给。
import type { LayerEdit } from '../../../runtime/interpreters/layers.ts';
import type { Layer } from './layers-model.ts';

type Gate = { readonly enabled: boolean; readonly reason: string };
export type LayerActions = {
  readonly layerAdd: Gate;
  readonly layerDup: Gate;
  readonly layerDelete: Gate;
};

export function LayerTools({ layers, active, activeIndex, pull, pullReason, actions, onAdd, onDup, onDelete, onEdit, onPull }: {
  readonly layers: readonly Layer[];
  readonly active: string | null;
  readonly activeIndex: number;
  readonly pull: string | null;
  /** 空串 = 迁入可用。 */
  readonly pullReason: string;
  readonly actions: LayerActions;
  readonly onAdd: () => void;
  readonly onDup: (layer: string) => void;
  readonly onDelete: (layer: string) => void;
  readonly onEdit: (edit: LayerEdit) => void;
  readonly onPull: (layer: string) => void;
}) {
  return (
    <div data-testid="paint-layer-tools">
      {/* 照 draw 的 `layer-tools`：三排 `.btns`（增删 / 层序与迁入 / 批量显隐锁），
          每排三到四颗等宽，滚动区外，层再多也挤不掉。 */}
      <div className="btns">
        <button type="button" data-testid="paint-layer-add" title={actions.layerAdd.reason || '新增图层'} disabled={!actions.layerAdd.enabled} onClick={onAdd}>
          ＋ 新增图层
        </button>
        <button type="button" data-testid="paint-layer-dup" disabled={!actions.layerDup.enabled} title={actions.layerDup.reason || '复制当前图层'} onClick={() => active !== null && onDup(active)}>
          复制
        </button>
        <button type="button" data-testid="paint-layer-del" disabled={!actions.layerDelete.enabled} title={actions.layerDelete.reason || '删除当前图层'} onClick={() => {
          const target = layers.find((item) => item.id === active);
          if (target !== undefined && confirm(`删除图层「${target.name ?? target.id}」及其里的部件？`)) onDelete(target.id);
        }}>
          删除
        </button>
      </div>
      <div className="btns">
        <button type="button" data-testid="paint-layer-up" disabled={activeIndex < 0 || activeIndex >= layers.length - 1} title="当前图层上移一层" onClick={() => onEdit({ k: 'layerMove', layer: active ?? '', to: activeIndex + 1 })}>
          ↑
        </button>
        <button type="button" data-testid="paint-layer-down" disabled={activeIndex <= 0} title="当前图层下移一层" onClick={() => onEdit({ k: 'layerMove', layer: active ?? '', to: activeIndex - 1 })}>
          ↓
        </button>
        <button type="button" className={pull !== null && pull === active ? 'on' : undefined} data-testid="paint-layer-pull" disabled={pullReason !== ''} title={pullReason !== '' ? pullReason : '进拾取：在画布上点一个实例搬进当前层；Esc / 右键取消'} onClick={() => active !== null && onPull(active)}>
          迁入
        </button>
      </div>
      <div className="btns">
        <button type="button" data-testid="paint-layers-hide" disabled={layers.length === 0} title="所有图层都隐藏（一次编辑，一步撤销）" onClick={() => onEdit({ k: 'layersVisible', visible: false })}>
          全隐
        </button>
        <button type="button" data-testid="paint-layers-show" disabled={layers.length === 0} title="所有图层都显示" onClick={() => onEdit({ k: 'layersVisible', visible: true })}>
          全显
        </button>
        <button type="button" data-testid="paint-layers-lock" disabled={layers.length === 0} title="锁定所有图层" onClick={() => onEdit({ k: 'layersLock', locked: true })}>
          全锁
        </button>
        <button type="button" data-testid="paint-layers-unlock" disabled={layers.length === 0} title="解锁所有图层" onClick={() => onEdit({ k: 'layersLock', locked: false })}>
          全解
        </button>
      </div>
    </div>
  );
}
