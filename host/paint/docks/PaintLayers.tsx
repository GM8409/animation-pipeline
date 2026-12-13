// B8k · 图层管理器：draw 的 layer → shape 树 + 层操作（新增 / 复制 / 删除 / 显隐 / 锁定 / 拖拽排序）
//
// 数据里的 `layers` 数组是整层 z（底→顶），`parts` 数组是层内前后；侧栏按 draw 的方式
// **反着列**（顶层在上、层内顶层在上）。展开 / 收起只是本页 UI，不写盘。
import { useState, type MouseEvent } from 'react';
import type { SceneState } from '../../app/state.ts';
import { partBindsOf } from '../../../runtime/bones.ts';
import { layersOf, partsOfLayer } from '../../../runtime/interpreters/layers.ts';
import type { LayerEdit } from '../../../runtime/interpreters/layers.ts';
import { paintLayerActions } from '../ops/paint-policy.ts';

type Layer = ReturnType<typeof layersOf>[number];
import { findProto } from '../../app/lookup.ts';

interface PartRow {
  readonly id: string;
  readonly name?: string;
  readonly visible?: boolean;
}

export function PaintLayers({
  state,
  kind,
  part,
  layer: currentLayer,
  onPickPart,
  onPickLayer,
  onLayerAdd,
  onLayerDup,
  onLayerDelete,
  onLayerEdit,
  onLayerPreview,
  onLayerCommit,
  onFocusLayer,
  mode,
  pull,
  onPull,
}: {
  readonly state: SceneState;
  readonly kind: string | null;
  readonly part: string | null;
  readonly layer: string | null;
  readonly onPickPart: (part: string) => void;
  readonly onPickLayer: (layer: string) => void;
  readonly onLayerAdd: () => void;
  readonly onLayerDup: (layer: string) => void;
  readonly onLayerDelete: (layer: string) => void;
  readonly onLayerEdit: (edit: LayerEdit) => void;
  /** M3-03：整层不透明度的实时改动（同一层一次拖动只占一步撤销）。 */
  readonly onLayerPreview: (edit: LayerEdit & { readonly k: 'layerOpacity' }) => void;
  readonly onLayerCommit: (edit: LayerEdit & { readonly k: 'layerOpacity' }) => void;
  /** M3-01：视角锚定到这一层（空层按钮禁用）。 */
  readonly onFocusLayer: (layer: string) => void;
  /** M3-04 迁入实例：只在对象模式 + 当前层未锁 + 图层数 > 1 时可用。 */
  readonly mode: string;
  readonly pull: string | null;
  readonly onPull: (layer: string) => void;
}) {
  const found = state.scene === null || kind === null ? null : findProto(state.scene, kind);
  const proto = found?.proto.engine === 'fig' ? found.proto : null;
  const layers = proto === null ? [] : layersOf(proto);
  const [filter, setFilter] = useState('');
  const query = filter.trim().toLowerCase();
  const shown = query === '' ? layers : layers.filter((layer) => (layer.name ?? layer.id).toLowerCase().includes(query));
  const binds = new Map((proto === null ? [] : partBindsOf(proto)).map((item) => [item.id, item.bone] as const));
  const active = currentLayer ?? layers[0]?.id ?? null;
  const activeIndex = layers.findIndex((layer) => layer.id === active);
  const layerActions = paintLayerActions({ hasProject: proto !== null, layerCount: layers.length, hasActiveLayer: active !== null });
  const moveLayer = (source: string, target: string, above: boolean): void => {
    if (source === target) return;
    const without = layers.map((item) => item.id).filter((id) => id !== source);
    const at = without.indexOf(target);
    if (at < 0) return;
    onLayerEdit({ k: 'layerMove', layer: source, to: at + (above ? 1 : 0) });
  };
  const movePart = (partId: string, dstLayer: string, targetId: string, above: boolean): void => {
    if (proto === null) return;
    const ids = partsOfLayer(proto, dstLayer).map((item) => item.id).filter((id) => id !== partId);
    const j = ids.indexOf(targetId);
    onLayerEdit({ k: 'partMove', part: partId, layer: dstLayer, at: j < 0 ? ids.length : j + (above ? 1 : 0) });
  };
  const activeLayer = layers.find((item) => item.id === active) ?? null;
  const pullReason = mode !== 'object'
    ? '迁入实例只在对象模式可用（先回对象）'
    : (layers.length <= 1
      ? '只有一层：没有可迁入的目标'
      : (activeLayer === null ? '先选一层' : (activeLayer.locked === true ? '当前图层已锁定，先解锁' : '')));
  return (
    <>
      <h2>图层（{kind ?? '未选素材'}）</h2>
      <input className="paint-filter" data-testid="paint-layer-filter" value={filter} placeholder="筛选图层" onChange={(event) => setFilter(event.target.value)} />
      <ul className="paint-list paint-tree" data-testid="paint-parts">
        {shown.slice().reverse().map((layer) => (
          <LayerRow
            key={layer.id}
            layer={layer}
            members={proto === null ? [] : partsOfLayer(proto, layer.id)}
            binds={binds}
            currentLayer={active}
            part={part}
            showParts={query === ''}
            onPickPart={onPickPart}
            onPickLayer={onPickLayer}
            onLayerEdit={onLayerEdit}
            onFocusLayer={onFocusLayer}
            onMovePart={movePart}
            onDropLayer={moveLayer}
          />
        ))}
        {shown.length === 0 ? <li className="muted">{query === '' ? '这份素材没有层' : `没有匹配「${filter.trim()}」的图层`}</li> : null}
      </ul>
      <div className="layer-tools" data-testid="paint-layer-tools">
        <button type="button" data-testid="paint-layer-add" title={layerActions.layerAdd.reason || '新增图层'} disabled={!layerActions.layerAdd.enabled} onClick={onLayerAdd}>
          ＋ 新增图层
        </button>
        <button type="button" data-testid="paint-layer-dup" title={layerActions.layerDup.reason || '复制当前图层'} disabled={!layerActions.layerDup.enabled} onClick={() => active !== null && onLayerDup(active)}>
          复制
        </button>
        <button type="button" data-testid="paint-layer-del" title={layerActions.layerDelete.reason || '删除当前图层'} disabled={!layerActions.layerDelete.enabled} onClick={() => {
          const target = layers.find((item) => item.id === active);
          if (target !== undefined && confirm(`删除图层「${target.name ?? target.id}」及其里的部件？`)) onLayerDelete(target.id);
        }}>
          删除
        </button>
        <button type="button" data-testid="paint-layer-up" title={activeIndex >= layers.length - 1 ? '已经在最上层' : '当前图层上移一层'} disabled={activeIndex < 0 || activeIndex >= layers.length - 1} onClick={() => onLayerEdit({ k: 'layerMove', layer: active!, to: activeIndex + 1 })}>
          ↑
        </button>
        <button type="button" data-testid="paint-layer-down" title={activeIndex <= 0 ? '已经在最下层' : '当前图层下移一层'} disabled={activeIndex <= 0} onClick={() => onLayerEdit({ k: 'layerMove', layer: active!, to: activeIndex - 1 })}>
          ↓
        </button>
        <button type="button" data-testid="paint-layer-pull" data-on={pull !== null && pull === active ? '1' : '0'} title={pullReason !== '' ? pullReason : (pull !== null && pull === active ? '再点一次取消迁入' : '点一下进拾取：在画布上点一个实例（组合按整组）搬进当前层；Esc / 右键取消')} disabled={pullReason !== ''} onClick={() => active !== null && onPull(active)}>
          迁入
        </button>
        <button type="button" data-testid="paint-layers-hide" title="所有图层都隐藏（一次编辑，一步撤销）" disabled={layers.length === 0} onClick={() => onLayerEdit({ k: 'layersVisible', visible: false })}>
          全隐
        </button>
        <button type="button" data-testid="paint-layers-show" title="所有图层都显示" disabled={layers.length === 0} onClick={() => onLayerEdit({ k: 'layersVisible', visible: true })}>
          全显
        </button>
        <button type="button" data-testid="paint-layers-lock" title="锁定所有图层" disabled={layers.length === 0} onClick={() => onLayerEdit({ k: 'layersLock', locked: true })}>
          全锁
        </button>
        <button type="button" data-testid="paint-layers-unlock" title="解锁所有图层" disabled={layers.length === 0} onClick={() => onLayerEdit({ k: 'layersLock', locked: false })}>
          全解
        </button>
      </div>
      <OpacitySlider
        layer={layers.find((item) => item.id === active) ?? null}
        locked={layers.find((item) => item.id === active)?.locked === true}
        onPreview={onLayerPreview}
        onCommit={onLayerCommit}
      />
    </>
  );
}

/** 整层不透明度（M3-03，抄 draw 的 `layerOpacity` 0–100 滑杆）：
 *  拖动中实时改画布（`editLive` 同层一个会话 → 一步撤销），松手收掉会话。 */
function OpacitySlider({
  layer,
  locked,
  onPreview,
  onCommit,
}: {
  readonly layer: Layer | null;
  readonly locked: boolean;
  /** 拖动中：只改本地预览（不写盘）。 */
  readonly onPreview: (edit: LayerEdit & { readonly k: 'layerOpacity' }) => void;
  /** 松手：把最终值写一次盘（一次编辑 = 一步撤销）。 */
  readonly onCommit: (edit: LayerEdit & { readonly k: 'layerOpacity' }) => void;
}) {
  // 拖动中的值先落在本地：`layer.opacity` 是已提交值，不跟手，靠它会让滑块弹回去、
  // 松手提交的也是旧值（§6：拖动只预览、松手才写一次）。
  const [draft, setDraft] = useState<{ id: string; value: number } | null>(null);
  const pct = draft !== null && draft.id === layer?.id ? draft.value : Math.round((layer?.opacity ?? 1) * 100);
  const current = (): (LayerEdit & { readonly k: 'layerOpacity' }) | null =>
    layer === null ? null : { k: 'layerOpacity', layer: layer.id, opacity: pct / 100 };
  return (
    <div className="layer-tools" data-testid="paint-layer-opacity-row">
      <span className="muted" style={{ whiteSpace: 'nowrap' }}>不透明度</span>
      <input
        type="range"
        data-testid="paint-layer-opacity"
        aria-label="当前图层不透明度"
        min={0}
        max={100}
        step={1}
        value={pct}
        disabled={layer === null}
        title={layer === null ? '先选一层' : locked ? '图层已锁定（仍可调，draw 同口径）' : '整层不透明度：只影响渲染权重，不改部件颜色'}
        onChange={(event) => {
          if (layer === null) return;
          const next = Math.min(100, Math.max(0, Math.round(Number(event.target.value))));
          if (!Number.isFinite(next)) return;
          onPreview({ k: 'layerOpacity', layer: layer.id, opacity: next / 100 });
          setDraft({ id: layer.id, value: next });
        }}
        onPointerUp={() => { const edit = current(); if (edit !== null) onCommit(edit); setDraft(null); }}
        onKeyUp={() => { const edit = current(); if (edit !== null) onCommit(edit); setDraft(null); }}
        onBlur={() => { const edit = current(); if (edit !== null) onCommit(edit); setDraft(null); }}
        style={{ width: 110 }}
      />
      <span className="muted" data-testid="paint-layer-opacity-value">{pct}%</span>
    </div>
  );
}

function LayerRow({
  layer,
  members,
  binds,
  currentLayer,
  part,
  showParts,
  onPickPart,
  onPickLayer,
  onLayerEdit,
  onFocusLayer,
  onMovePart,
  onDropLayer,
}: {
  readonly layer: Layer;
  readonly members: readonly PartRow[];
  readonly binds: ReadonlyMap<string, string | null>;
  readonly currentLayer: string | null;
  readonly part: string | null;
  readonly showParts: boolean;
  readonly onPickPart: (part: string) => void;
  readonly onPickLayer: (layer: string) => void;
  readonly onLayerEdit: (edit: LayerEdit) => void;
  readonly onFocusLayer: (layer: string) => void;
  /** M3-05：实例行拖动（同层换序 / 跨层换层）；`above` 是相对目标行的上 / 下。 */
  readonly onMovePart: (part: string, dstLayer: string, target: string, above: boolean) => void;
  readonly onDropLayer: (source: string, target: string, above: boolean) => void;
}) {
  const [open, setOpen] = useState(true);
  const [drop, setDrop] = useState<'above' | 'below' | null>(null);
  const [partDrop, setPartDrop] = useState<{ readonly id: string; readonly mode: 'above' | 'below' } | null>(null);
  const [rename, setRename] = useState<string | null>(null);
  const locked = layer.locked === true;
  const hidden = layer.visible === false;
  const stop = (event: MouseEvent<HTMLButtonElement>): void => event.stopPropagation();
  const commitRename = (save: boolean): void => {
    if (rename === null) return;
    const next = rename.trim();
    if (save && next !== '' && next !== (layer.name ?? layer.id)) onLayerEdit({ k: 'layerRename', layer: layer.id, name: next });
    setRename(null);
  };
  return (
    <li
      data-testid={`paint-layer-${layer.id}`}
      data-on={currentLayer === layer.id || members.some((item) => item.id === part) ? '1' : '0'}
      data-visible={hidden ? '0' : '1'}
      className={drop === null ? '' : `drop-${drop}`}
      draggable
      onDragStart={(event) => {
        if ((event.target as HTMLElement).closest('button, input') !== null) {
          event.preventDefault();
          return;
        }
        event.dataTransfer.setData('text/plain', layer.id);
        event.dataTransfer.effectAllowed = 'move';
      }}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes('text/plain') || event.dataTransfer.types.includes('application/x-paint-part')) event.preventDefault();
        const rect = event.currentTarget.getBoundingClientRect();
        setDrop(event.clientY - rect.top < rect.height / 2 ? 'above' : 'below');
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDrop(null);
      }}
      onDrop={(event) => {
        event.preventDefault();
        const part = event.dataTransfer.getData('application/x-paint-part');
        if (part !== '') {
          setDrop(null);
          setPartDrop(null);
          onMovePart(part, layer.id, '', false);
          return;
        }
        const source = event.dataTransfer.getData('text/plain');
        const above = drop === 'above';
        setDrop(null);
        if (source !== '' && source !== layer.id) onDropLayer(source, layer.id, above);
      }}
    >
      <details open={showParts && open} onToggle={(event) => setOpen(event.currentTarget.open)}>
        <summary className="paint-layer-row" onClick={(event) => { event.preventDefault(); onPickLayer(layer.id); }}>
          <button type="button" className="paint-layer-caret" data-testid={`paint-layer-caret-${layer.id}`} disabled={!showParts || members.length === 0} title={open ? '收起实例' : '展开实例'} onClick={(event) => { event.preventDefault(); event.stopPropagation(); setOpen((prev) => !prev); }}>
            {open ? '▾' : '▸'}
          </button>
          {rename === null
            ? <span className="paint-layer-name" onDoubleClick={(event) => { event.stopPropagation(); setRename(layer.name ?? layer.id); }}>{layer.name ?? layer.id}</span>
            : <input className="paint-layer-rename" data-testid={`paint-layer-rename-${layer.id}`} autoFocus value={rename} onClick={(event) => event.stopPropagation()} onChange={(event) => setRename(event.target.value)} onBlur={() => commitRename(true)} onKeyDown={(event) => { event.stopPropagation(); if (event.key === 'Enter') commitRename(true); else if (event.key === 'Escape') commitRename(false); }} />}
          <span className="badge">{members.length}</span>
          <span className="paint-layer-actions">
            <button
              type="button"
              data-testid={`paint-layer-focus-${layer.id}`}
              title={members.length === 0 ? '这一层还没有部件，没法锚定视角' : '视角锚定这一层（画布 fit 到它的包围盒）'}
              disabled={members.length === 0}
              onClick={(event) => { stop(event); onFocusLayer(layer.id); }}
            >
              ◎
            </button>
            <button
              type="button"
              data-testid={`paint-layer-lock-${layer.id}`}
              title={locked ? '解锁图层' : '锁定图层'}
              onClick={(event) => { stop(event); onLayerEdit({ k: 'layerLock', layer: layer.id, locked: !locked }); }}
            >
              {locked ? '锁' : '开'}
            </button>
            <button
              type="button"
              data-testid={`paint-layer-eye-${layer.id}`}
              title={hidden ? '显示图层' : '隐藏图层'}
              onClick={(event) => { stop(event); onLayerEdit({ k: 'layerVisible', layer: layer.id, visible: hidden }); }}
            >
              {hidden ? '隐' : '显'}
            </button>
          </span>
        </summary>
        {showParts ? <ul className="paint-list">
          {members.slice().reverse().map((item) => (
            <li
              key={item.id}
              className={partDrop === null || partDrop.id !== item.id ? 'row' : `row drop-${partDrop.mode}`}
              data-testid={`paint-part-${item.id}`}
              data-bone={binds.get(item.id) ?? ''}
              data-on={item.id === part ? '1' : '0'}
              data-visible={item.visible === false ? '0' : '1'}
              draggable={!locked}
              onDragStart={(event) => {
                if ((event.target as HTMLElement).closest('button, input') !== null) {
                  event.preventDefault();
                  return;
                }
                event.dataTransfer.setData('application/x-paint-part', item.id);
                event.dataTransfer.effectAllowed = 'move';
                event.stopPropagation();
              }}
              onDragOver={(event) => {
                if (!event.dataTransfer.types.includes('application/x-paint-part')) return;
                event.preventDefault();
                event.stopPropagation();
                const rect = event.currentTarget.getBoundingClientRect();
                setPartDrop({ id: item.id, mode: event.clientY - rect.top < rect.height / 2 ? 'above' : 'below' });
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPartDrop(null);
              }}
              onDrop={(event) => {
                const source = event.dataTransfer.getData('application/x-paint-part');
                if (source === '') return;
                event.preventDefault();
                event.stopPropagation();
                const above = partDrop !== null && partDrop.id === item.id ? partDrop.mode === 'above' : true;
                setPartDrop(null);
                onMovePart(source, layer.id, item.id, above);
              }}
            >
              <button type="button" className="paint-part-eye" data-testid={`paint-part-eye-${item.id}`} disabled={locked} title={item.visible === false ? '显示实例' : '隐藏实例'} onClick={(event) => { stop(event); onLayerEdit({ k: 'partVisible', part: item.id, visible: item.visible === false }); }}>
                {item.visible === false ? '隐' : '显'}
              </button>
              <button type="button" className="paint-part-row" disabled={locked} onClick={() => onPickPart(item.id)} title={locked ? '图层已锁定' : '选中这块部件（可上下拖改层内顺序，拖到别层 = 换层）'}>
                <span>{item.name ?? item.id}</span>
                <span className="muted">{binds.get(item.id) ?? '未绑骨'}</span>
              </button>
            </li>
          ))}
          {members.length === 0 ? <li className="muted">这一层还没有部件</li> : null}
        </ul> : null}
      </details>
    </li>
  );
}
