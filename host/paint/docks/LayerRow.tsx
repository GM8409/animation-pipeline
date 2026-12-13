// 一行图层：把手（`summary`）+ 空/锁/显三个小开关 + 实例行列表。P2 从 `PaintLayers.tsx` 切出。
//
// 拖拽是本文件最绕的部分：拖层用 `text/plain`、拖实例用 `application/x-paint-part`，
// 两者都在 `li` 上接 `dragover` / `drop`；实例行再 `stopPropagation`，免得一次拖动被层接走。
import { useState } from 'react';
import type { LayerEdit } from '../../../runtime/interpreters/layers.ts';
import { layerDropProps } from './layer-drop.ts';
import type { LayerRowProps, PartRow } from './layers-model.ts';

type DropSide = 'above' | 'below' | null;

export function LayerRow(props: LayerRowProps) {
  const { layer, members, part, currentLayer } = props;
  const [open, setOpen] = useState(true);
  const [drop, setDrop] = useState<DropSide>(null);
  const [partDrop, setPartDrop] = useState<{ readonly id: string; readonly mode: 'above' | 'below' } | null>(null);
  const [rename, setRename] = useState<string | null>(null);
  const locked = layer.locked === true;
  const hidden = layer.visible === false;
  const commitRename = (save: boolean): void => {
    if (rename === null) return;
    const next = rename.trim();
    if (save && next !== '' && next !== (layer.name ?? layer.id)) props.onLayerEdit({ k: 'layerRename', layer: layer.id, name: next });
    setRename(null);
  };
  return (
    <li
      data-testid={`paint-layer-${layer.id}`}
      data-on={currentLayer === layer.id || members.some((item) => item.id === part) ? '1' : '0'}
      data-visible={hidden ? '0' : '1'}
      className={drop === null ? '' : `drop-${drop}`}
      draggable
      {...layerDropProps({
        layerId: layer.id,
        drop,
        setDrop,
        onClearPartDrop: () => setPartDrop(null),
        onDropLayer: props.onDropLayer,
        onDropPart: (partId, target) => props.onMovePart(partId, target, '', false),
      })}
    >
      <details open={props.showParts && open} onToggle={(event) => setOpen(event.currentTarget.open)}>
        <summary className="paint-layer-row" onClick={(event) => { event.preventDefault(); props.onPickLayer(layer.id); }}>
          <LayerHead
            layer={layer}
            count={members.length}
            hidden={hidden}
            locked={locked}
            open={open}
            canExpand={props.showParts && members.length > 0}
            onToggleOpen={() => setOpen((prev) => !prev)}
            rename={rename}
            onRename={setRename}
            onCommitRename={commitRename}
            onLayerEdit={props.onLayerEdit}
            onFocusLayer={props.onFocusLayer}
          />
        </summary>
        {props.showParts ? (
          <ul className="paint-list">
            {members.slice().reverse().map((item) => (
              <PartRowItem
                key={item.id}
                item={item}
                bone={props.binds.get(item.id) ?? null}
                picked={item.id === part}
                locked={locked}
                drop={partDrop !== null && partDrop.id === item.id ? partDrop.mode : null}
                onDrop={setPartDrop}
                onPickPart={props.onPickPart}
                onLayerEdit={props.onLayerEdit}
                onMovePart={props.onMovePart}
                layerId={layer.id}
              />
            ))}
            {members.length === 0 ? <li className="muted">这一层还没有部件</li> : null}
          </ul>
        ) : null}
      </details>
    </li>
  );
}

const stop = (event: { stopPropagation: () => void }): void => event.stopPropagation();

/** 把手那一行：展开箭头 / 名字（双击改名）/ 部件数 / 锚定 · 锁 · 显。 */
function LayerHead({ layer, count, hidden, locked, open, canExpand, onToggleOpen, rename, onRename, onCommitRename, onLayerEdit, onFocusLayer }: {
  readonly layer: LayerRowProps['layer'];
  readonly count: number;
  readonly hidden: boolean;
  readonly locked: boolean;
  readonly open: boolean;
  readonly canExpand: boolean;
  readonly onToggleOpen: () => void;
  readonly rename: string | null;
  readonly onRename: (next: string) => void;
  readonly onCommitRename: (save: boolean) => void;
  readonly onLayerEdit: (edit: LayerEdit) => void;
  readonly onFocusLayer: (layer: string) => void;
}) {
  return (
    <>
      <button type="button" className="paint-layer-caret" data-testid={`paint-layer-caret-${layer.id}`} disabled={!canExpand} title={open ? '收起实例' : '展开实例'} onClick={(event) => { event.preventDefault(); event.stopPropagation(); onToggleOpen(); }}>
        {open ? '▾' : '▸'}
      </button>
      {rename === null
        ? <span className="paint-layer-name" onDoubleClick={(event) => { event.stopPropagation(); onRename(layer.name ?? layer.id); }}>{layer.name ?? layer.id}</span>
        : <input className="paint-layer-rename" data-testid={`paint-layer-rename-${layer.id}`} autoFocus value={rename} onClick={(event) => event.stopPropagation()} onChange={(event) => onRename(event.target.value)} onBlur={() => onCommitRename(true)} onKeyDown={(event) => { event.stopPropagation(); if (event.key === 'Enter') onCommitRename(true); else if (event.key === 'Escape') onCommitRename(false); }} />}
      <span className="badge">{count}</span>
      <span className="paint-layer-actions">
        <button
          type="button"
          data-testid={`paint-layer-focus-${layer.id}`}
          title={count === 0 ? '这一层还没有部件，没法锚定视角' : '视角锚定这一层（画布 fit 到它的包围盒）'}
          disabled={count === 0}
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
    </>
  );
}

/** 实例行：显隐小按钮 + 名字 / 骨名；可上下拖改层内顺序，拖到别层 = 换层。 */
function PartRowItem({ item, bone, picked, locked, drop, layerId, onDrop, onPickPart, onLayerEdit, onMovePart }: {
  readonly item: PartRow;
  readonly bone: string | null;
  readonly picked: boolean;
  readonly locked: boolean;
  readonly drop: 'above' | 'below' | null;
  readonly layerId: string;
  readonly onDrop: (next: { readonly id: string; readonly mode: 'above' | 'below' } | null) => void;
  readonly onPickPart: (part: string) => void;
  readonly onLayerEdit: (edit: LayerEdit) => void;
  readonly onMovePart: (part: string, dstLayer: string, target: string, above: boolean) => void;
}) {
  return (
    <li
      className={drop === null ? 'row' : `row drop-${drop}`}
      data-testid={`paint-part-${item.id}`}
      data-bone={bone ?? ''}
      data-on={picked ? '1' : '0'}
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
        onDrop({ id: item.id, mode: event.clientY - rect.top < rect.height / 2 ? 'above' : 'below' });
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) onDrop(null);
      }}
      onDrop={(event) => {
        const source = event.dataTransfer.getData('application/x-paint-part');
        if (source === '') return;
        event.preventDefault();
        event.stopPropagation();
        const above = drop === null ? true : drop === 'above';
        onDrop(null);
        onMovePart(source, layerId, item.id, above);
      }}
    >
      <button type="button" className="paint-part-eye" data-testid={`paint-part-eye-${item.id}`} disabled={locked} title={item.visible === false ? '显示实例' : '隐藏实例'} onClick={(event) => { stop(event); onLayerEdit({ k: 'partVisible', part: item.id, visible: item.visible === false }); }}>
        {item.visible === false ? '隐' : '显'}
      </button>
      <button type="button" className="paint-part-row" disabled={locked} onClick={() => onPickPart(item.id)} title={locked ? '图层已锁定' : '选中这块部件（可上下拖改层内顺序，拖到别层 = 换层）'}>
        <span>{item.name ?? item.id}</span>
        <span className="muted">{bone ?? '未绑骨'}</span>
      </button>
    </li>
  );
}
