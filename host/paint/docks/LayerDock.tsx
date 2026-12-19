// 图层属性坞（draw `#dock-layer`，`web/index.html:212-230`）：当前层的改名 / 整层不透明度 /
// 迁入实例。图层树本身仍在左栏图层面板；这张坞只编辑「当前选中层」的属性。
import { useEffect, useState } from 'react';
import type { FigProto } from '../../../contract/fig-types.ts';
import { layersOf } from '../../../runtime/interpreters/layers.ts';
import type { LayerEdit } from '../../../runtime/interpreters/layers.ts';
import { isRefLayer } from '../../../runtime/interpreters/layer-kinds.ts';
import { DockFrame } from '../../components/dock/DockFrame.tsx';
import { LayerOpacity } from './LayerOpacity.tsx';
import { pullReasonOf } from './layers-model.ts';
import type { Layer } from './layers-model.ts';

type OpacityEdit = LayerEdit & { readonly k: 'layerOpacity' };

export interface LayerDockProps {
  readonly proto: FigProto | null;
  readonly layerId: string | null;
  readonly mode: string;
  readonly pull: string | null;
  readonly onEdit: (edit: LayerEdit) => void;
  readonly onPreview: (edit: OpacityEdit) => void;
  readonly onCommit: (edit: OpacityEdit) => void;
  readonly onPull: (layer: string) => void;
}

export function LayerDock({ proto, layerId, mode, pull, onEdit, onPreview, onCommit, onPull }: LayerDockProps) {
  const layers: readonly Layer[] = proto === null ? [] : layersOf(proto);
  const active = layers.find((item) => item.id === layerId) ?? null;
  const [draft, setDraft] = useState('');
  useEffect(() => {
    setDraft(active?.name ?? active?.id ?? '');
  }, [active?.id, active?.name]);
  const reason = pullReasonOf(mode, layers, active);
  const refLayer = isRefLayer(active);
  const commitName = (): void => {
    if (active === null) return;
    const next = draft.trim();
    if (next === '' || next === (active.name ?? active.id)) {
      setDraft(active.name ?? active.id);
      return;
    }
    onEdit({ k: 'layerRename', layer: active.id, name: next });
  };
  return (
    <DockFrame id="layer" title="图层属性" summary={active === null ? undefined : `${active.id}`}>
      {active === null ? (
        <p className="note" data-testid="paint-layer-dock-empty">先在图层面板选一个图层。</p>
      ) : (
        <>
          <label className="row">
            <span>名称</span>
            <input
              type="text"
              spellCheck={false}
              data-testid="paint-layer-dock-name"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onBlur={commitName}
              onKeyDown={(event) => {
                if (event.key === 'Enter') { event.currentTarget.blur(); }
                if (event.key === 'Escape') { setDraft(active.name ?? active.id); event.currentTarget.blur(); }
              }}
            />
          </label>
          <LayerOpacity layer={active} onPreview={onPreview} onCommit={onCommit} />
          {refLayer ? (
            <p className="note" data-testid="paint-layer-dock-ref-note">
              参考图层：{active.ref?.name ?? active.ref?.src ?? '图片'}（{Math.round(active.ref?.box.w ?? 0)}×{Math.round(active.ref?.box.h ?? 0)}）。只作底图，不进部件 / 剪辑区；解锁后可在画布拖框或拖角调整范围。
            </p>
          ) : null}
          <details className="dock-sect" open>
            <summary>操作</summary>
            <div className="dock-sect-b">
              <div className="btns">
                <button
                  type="button"
                  className={pull === active.id ? 'on' : undefined}
                  data-testid="paint-layer-dock-pull"
                  disabled={reason !== ''}
                  title={reason === '' ? (pull === active.id ? '取消迁入拾取' : '点画布上的实例，把它迁进当前层') : reason}
                  onClick={() => onPull(active.id)}
                >
                  {pull === active.id ? '取消迁入' : '迁入实例'}
                </button>
              </div>
              {reason === '' ? null : <p className="note">{reason}</p>}
            </div>
          </details>
          <p className="note">
            图层是容器：里面的几何实例和手绘笔迹一起参与层级排序。也可以把别的图层里的实例迁进来：点「迁入实例」后在画布上点它，组合会整组搬、不解散。
          </p>
        </>
      )}
    </DockFrame>
  );
}