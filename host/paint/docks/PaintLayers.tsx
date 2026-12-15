// B8k · 图层管理器：draw 的 layer → shape 树 + 层操作（新增 / 复制 / 删除 / 显隐 / 锁定 / 拖拽排序）
//
// 数据里的 `layers` 数组是整层 z（底→顶），`parts` 数组是层内前后；侧栏按 draw 的方式
// **反着列**（顶层在上、层内顶层在上）。展开 / 收起只是本页 UI，不写盘。
//
// P2：类型与三个"算落点"的纯函数 → `layers-model.ts`；工具条 → `LayerTools.tsx`；
// 不透明度 → `LayerOpacity.tsx`；单行 → `LayerRow.tsx`。这里只剩取数与排版。
import { useState } from 'react';
import { partBindsOf } from '../../../runtime/bones.ts';
import { layersOf, partsOfLayer } from '../../../runtime/interpreters/layers.ts';
import { paintLayerActions } from '../ops/paint-policy.ts';
import { findProto } from '../../lookup.ts';
import { LayerRow } from './LayerRow.tsx';
import { LayerTools } from './LayerTools.tsx';
import { LayerOpacity } from './LayerOpacity.tsx';
import { layerMoveTo, partMoveTo, pullReasonOf } from './layers-model.ts';
import type { PaintLayersProps } from './layers-model.ts';

export function PaintLayers(props: PaintLayersProps) {
  const { state, kind, part, mode, pull } = props;
  const target = props.current ?? kind;
  const found = state.scene === null || target === null ? null : findProto(state.scene, target);
  const proto = found?.proto.engine === 'fig' ? found.proto : null;
  const layers = proto === null ? [] : layersOf(proto);
  const [filter, setFilter] = useState('');
  const query = filter.trim().toLowerCase();
  const shown = query === '' ? layers : layers.filter((layer) => (layer.name ?? layer.id).toLowerCase().includes(query));
  const binds = new Map((proto === null ? [] : partBindsOf(proto)).map((item) => [item.id, item.bone] as const));
  const active = props.layer ?? layers[0]?.id ?? null;
  const activeIndex = layers.findIndex((layer) => layer.id === active);
  const activeLayer = layers.find((item) => item.id === active) ?? null;
  const layerActions = paintLayerActions({ hasProject: proto !== null, layerCount: layers.length, hasActiveLayer: active !== null });
  const pullReason = pullReasonOf(mode, layers, activeLayer);
  return (
    <>
      <h2>图层（{found?.proto.kind ?? target ?? '未选素材'}）</h2>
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
            onPickPart={props.onPickPart}
            onPickLayer={props.onPickLayer}
            onLayerEdit={props.onLayerEdit}
            onFocusLayer={props.onFocusLayer}
            onMovePart={(partId, dstLayer, targetId, above) => {
              if (proto === null) return;
              props.onLayerEdit(partMoveTo(proto, partId, dstLayer, targetId, above));
            }}
            onDropLayer={(source, target, above) => {
              const edit = layerMoveTo(layers, source, target, above);
              if (edit !== null) props.onLayerEdit(edit);
            }}
          />
        ))}
        {shown.length === 0 ? <li className="muted">{query === '' ? '这份素材没有层' : `没有匹配「${filter.trim()}」的图层`}</li> : null}
      </ul>
      <LayerTools
        layers={layers}
        active={active}
        activeIndex={activeIndex}
        pull={pull}
        pullReason={pullReason}
        actions={layerActions}
        onAdd={props.onLayerAdd}
        onDup={props.onLayerDup}
        onDelete={props.onLayerDelete}
        onEdit={props.onLayerEdit}
        onPull={props.onPull}
      />
      <LayerOpacity layer={activeLayer} onPreview={props.onLayerPreview} onCommit={props.onLayerCommit} />
    </>
  );
}
