// 一行图层 + 它下面的实例行。结构与图标全部照 draw 的图层树（`apps/paint/src/view/layers.js` + `icons.js`）：
// 展开箭头 `.lyc`（chevronDown / chevronRight，11px）、层图标 `.lyico`（layers，12px）、名称 `.nm`、
// 计数 `.cnt`、锚定 `.lyf`（target，11px）、锁 `.lyl`（lock / unlock，13px）、显隐 `.lye`（eye / eyeOff，13px）；
// 实例行是 `.srow`：`.sind` 缩进 + `.sic > .sw` 色块 + `.nm` + `.sty` + `.sse`（eye / eyeOff，12px）。
//
// 拖拽是本文件最绕的部分：拖层用 `text/plain`、拖实例用 `application/x-paint-part`，
// 两者都在 `li` 上接 `dragover` / `drop`；实例行再 `stopPropagation`，免得一次拖动被层接走。
import { useState } from 'react';
import type { LayerEdit } from '../../../runtime/interpreters/layers.ts';
import { isRefLayer } from '../../../runtime/interpreters/layer-kinds.ts';
import { layerDropProps } from './layer-drop.ts';
import type { LayerRowProps, PartRow } from './layers-model.ts';

type DropSide = 'above' | 'below' | null;

/** draw `apps/paint/src/icons.js` 的原路径；16 视窗、1.4 描边、圆头圆角，一律 currentColor。 */
const DRAW_ICON_BODY = {
  eye: (
    <>
      <path d="M1.7 8s2.4-4.1 6.3-4.1S14.3 8 14.3 8s-2.4 4.1-6.3 4.1S1.7 8 1.7 8Z" />
      <circle cx="8" cy="8" r="2" />
    </>
  ),
  eyeOff: (
    <>
      <path d="M2.2 2.2l11.6 11.6" />
      <path d="M6.1 3.9A6.9 6.9 0 0 1 8 3.7c3.9 0 6.3 4.3 6.3 4.3a11 11 0 0 1-2.5 2.9" />
      <path d="M4 5A11 11 0 0 0 1.7 8s2.4 4.1 6.3 4.1c.7 0 1.4-.1 2-.3" />
      <path d="M6.6 6.6a2 2 0 0 0 2.8 2.8" />
    </>
  ),
  lock: (
    <>
      <rect x="3.4" y="7" width="9.2" height="6.4" rx="1.6" />
      <path d="M5.6 7V5.3a2.4 2.4 0 0 1 4.8 0V7" />
    </>
  ),
  unlock: (
    <>
      <rect x="3.4" y="7" width="9.2" height="6.4" rx="1.6" />
      <path d="M5.6 7V5.3a2.4 2.4 0 0 1 4.7-.8" />
    </>
  ),
  target: (
    <>
      <circle cx="8" cy="8" r="3.9" />
      <path d="M8 1.6v2.5M8 11.9v2.5M1.6 8h2.5M11.9 8h2.5" />
    </>
  ),
  chevronDown: <path d="M4.2 6.2 8 10l3.8-3.8" />,
  chevronRight: <path d="M6.2 4.2 10 8l-3.8 3.8" />,
  layers: (
    <>
      <path d="M8 2.2 13.4 5 8 7.8 2.6 5z" />
      <path d="M2.6 8 8 10.8 13.4 8" />
      <path d="M2.6 11 8 13.8 13.4 11" />
    </>
  ),
  image: (
    <>
      <rect x="2" y="2.8" width="12" height="10.4" rx="1.6" />
      <circle cx="5.7" cy="6.2" r="1.2" />
      <path d="M2.6 11.4 6.4 8l2.5 2.2 2.1-1.7 2.4 2" />
    </>
  ),
} as const;

type DrawIconName = keyof typeof DRAW_ICON_BODY;

export function DrawIcon({ name, size }: { readonly name: DrawIconName; readonly size: number }) {
  return (
    <svg
      viewBox="0 0 16 16"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {DRAW_ICON_BODY[name]}
    </svg>
  );
}

export function LayerRow(props: LayerRowProps) {
  const { layer, members, part, currentLayer } = props;
  const [open, setOpen] = useState(true);
  const [drop, setDrop] = useState<DropSide>(null);
  const [partDrop, setPartDrop] = useState<{ readonly id: string; readonly mode: 'above' | 'below' } | null>(null);
  const [rename, setRename] = useState<string | null>(null);
  const locked = layer.locked === true;
  const hidden = layer.visible === false;
  const refLayer = isRefLayer(layer);
  const on = currentLayer === layer.id || members.some((item) => item.id === part);
  const commitRename = (save: boolean): void => {
    if (rename === null) return;
    const next = rename.trim();
    if (save && next !== '' && next !== (layer.name ?? layer.id)) props.onLayerEdit({ k: 'layerRename', layer: layer.id, name: next });
    setRename(null);
  };
  return (
    <li
      data-testid={`paint-layer-${layer.id}`}
      data-on={on ? '1' : '0'}
      data-visible={hidden ? '0' : '1'}
      data-kind={refLayer ? 'ref' : 'paint'}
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
      <div className={on ? 'lyr on' : 'lyr'} onClick={() => props.onPickLayer(layer.id)}>
        <button
          type="button"
          className="lyc"
          data-testid={`paint-layer-caret-${layer.id}`}
          disabled={!props.showParts || members.length === 0}
          title={open ? '收起实例' : '展开实例'}
          onClick={(event) => { event.stopPropagation(); setOpen((prev) => !prev); }}
        >
          {members.length > 0 ? <DrawIcon name={open ? 'chevronDown' : 'chevronRight'} size={11} /> : null}
        </button>
        <span className="lyico" aria-hidden="true">
          <DrawIcon name={refLayer ? 'image' : 'layers'} size={12} />
        </span>
        {rename === null ? (
          <span className="nm" onDoubleClick={(event) => { event.stopPropagation(); setRename(layer.name ?? layer.id); }}>
            {layer.name ?? layer.id}
          </span>
        ) : (
          <input
            className="lyr-rename"
            data-testid={`paint-layer-rename-${layer.id}`}
            autoFocus
            value={rename}
            onClick={(event) => event.stopPropagation()}
            onChange={(event) => setRename(event.target.value)}
            onBlur={() => commitRename(true)}
            onKeyDown={(event) => { event.stopPropagation(); if (event.key === 'Enter') commitRename(true); else if (event.key === 'Escape') commitRename(false); }}
          />
        )}
        <span className="cnt">{refLayer ? '图' : (members.length || '')}</span>
        <button
          type="button"
          className="lyf"
          data-testid={`paint-layer-focus-${layer.id}`}
          title={refLayer ? '视角锚定到参考图框' : (members.length === 0 ? '这一层还没有部件，没法锚定视角' : '视角锚定这一层（画布 fit 到它的包围盒）')}
          disabled={!refLayer && members.length === 0}
          onClick={(event) => { event.stopPropagation(); props.onFocusLayer(layer.id); }}
        >
          <DrawIcon name="target" size={11} />
        </button>
        <button
          type="button"
          className={locked ? 'lyl on' : 'lyl'}
          data-testid={`paint-layer-lock-${layer.id}`}
          title={locked ? '图层已锁定（点一下解锁）' : '图层可编辑（点一下锁定）'}
          onClick={(event) => { event.stopPropagation(); props.onLayerEdit({ k: 'layerLock', layer: layer.id, locked: !locked }); }}
        >
          <DrawIcon name={locked ? 'lock' : 'unlock'} size={13} />
        </button>
        <button
          type="button"
          className={hidden ? 'lye off' : 'lye'}
          data-testid={`paint-layer-eye-${layer.id}`}
          title={hidden ? '显示图层' : '隐藏图层'}
          onClick={(event) => { event.stopPropagation(); props.onLayerEdit({ k: 'layerVisible', layer: layer.id, visible: hidden }); }}
        >
          <DrawIcon name={hidden ? 'eyeOff' : 'eye'} size={13} />
        </button>
      </div>
      {props.showParts && open && members.length > 0 ? (
        <div>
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
        </div>
      ) : null}
    </li>
  );
}

const stop = (event: { stopPropagation: () => void }): void => event.stopPropagation();

/** 实例行色块 / 类型：照 draw 的 `.sic > .sw` + `.sty`（色块取实例画法，类型给可读短词）。 */
function partSwatch(item: PartRow): string {
  const paint = item.paint;
  if (paint === undefined) return '#5b7fae';
  if (paint.type === 'paint') return paint.strokes[0]?.color ?? '#5b7fae';
  if (paint.type === 'shape') return paint.fill ?? paint.stroke ?? '#5b7fae';
  if (paint.type === 'text') return paint.fill ?? '#5b7fae';
  return '#5b7fae';
}

function partType(item: PartRow): string {
  const paint = item.paint;
  if (paint === undefined) return 'shape';
  if (paint.type === 'paint') return `${paint.strokes.length} 笔`;
  if (paint.type === 'shape') {
    if (paint.points !== undefined) return paint.faces !== undefined ? `${paint.faces.length} 面` : `${paint.points.length} 点`;
    return paint.radius !== undefined ? '圆角' : '矩形';
  }
  return paint.type === 'text' ? '文字' : '图片';
}

/** 实例行：对齐 draw 的 `.srow`（`.sind` 缩进 + `.sic > .sw` 颜色块 + `.nm` 名字 + `.sty` 类型 + `.sse` 显隐）。 */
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
  const hidden = item.visible === false;
  return (
    <div
      className={['srow', picked ? 'on' : '', drop === null ? '' : `drop-${drop}`].filter(Boolean).join(' ')}
      data-testid={`paint-part-${item.id}`}
      data-bone={bone ?? ''}
      data-on={picked ? '1' : '0'}
      data-visible={hidden ? '0' : '1'}
      draggable={!locked}
      onClick={() => onPickPart(item.id)}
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
      <span className="sind" />
      <span className="sic">
        <span className="sw" style={{ background: partSwatch(item) }} />
      </span>
      <span className="nm">{item.name ?? item.id}</span>
      <span className="sty">{partType(item)}</span>
      <button
        type="button"
        className={hidden ? 'sse off' : 'sse'}
        data-testid={`paint-part-eye-${item.id}`}
        title={hidden ? '显示实例' : '隐藏实例'}
        onClick={(event) => { stop(event); onLayerEdit({ k: 'partVisible', part: item.id, visible: hidden }); }}
      >
        <DrawIcon name={hidden ? 'eyeOff' : 'eye'} size={12} />
      </button>
    </div>
  );
}