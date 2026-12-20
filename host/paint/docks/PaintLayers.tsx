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
import { defaultPaintLayerIdOf, isRefLayer, paintLayersOf } from '../../../runtime/interpreters/layer-kinds.ts';
import { paintLayerActions } from '../ops/paint-policy.ts';
import { findProto } from '../../lookup.ts';
import { LayerRow } from './LayerRow.tsx';
import { SkeletonLayerRow } from './SkeletonLayerRow.tsx';
import { LayerTools } from './LayerTools.tsx';
import { LayerOpacity } from './LayerOpacity.tsx';
import { layerMoveTo, partMoveTo, pullReasonOf, skeletonRootOf, skeletonRowShown } from './layers-model.ts';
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
  // 骨架合成行（draw `view/layers.js:21-33`）：数据不在 layers 里，但在图层管理里要能看见、能管理；
  // 永远排在列表第一位（最高层），不混进可拖拽的图层行顺序。
  const bones = proto === null ? [] : proto.bones;
  const skelShown = skeletonRowShown(bones.length, query);
  const rootBone = skeletonRootOf(bones);
  const shownCount = shown.length + (skelShown ? 1 : 0);
  const chosen = props.layer !== null && layers.some((item) => item.id === props.layer) ? props.layer : null;
  const active = chosen ?? defaultPaintLayerIdOf(proto ?? { layers: [] });
  const activeIndex = layers.findIndex((layer) => layer.id === active);
  const activeLayer = layers.find((item) => item.id === active) ?? null;
  const layerActions = paintLayerActions({
    hasProject: proto !== null,
    layerCount: layers.length,
    paintLayerCount: proto === null ? 0 : paintLayersOf(proto).length,
    activeIsRef: isRefLayer(activeLayer),
    hasActiveLayer: active !== null,
  });
  const pullReason = pullReasonOf(mode, layers, activeLayer);
  return (
    <>
      {/* 图层面板先交代这份图层树属于哪份素材，并给「‹ 素材」返回素材清单：
          .layer-head（标题 + 筛选）+ .layer-list（树）+ .layer-tools（操作）。
          列表在 head 与 tools 之间独立滚动，层再多也不会把按钮挤出去。 */}
      <div className="layer-top">
        {props.onBack === undefined ? null : (
          <button type="button" className="layer-back" data-testid="paint-layers-back" title="返回素材清单" onClick={props.onBack}>
            <span aria-hidden="true">‹</span> 素材
          </button>
        )}
        <div className="item layer-asset" data-testid="paint-layer-asset" title="当前素材（这份图层树属于它）">
          <span className="dot" style={{ background: proto === null ? '#4c5665' : '#5b7fae' }} />
          <span className="nm">{target ?? '未选素材'}</span>
          <span className="tag">图层</span>
        </div>
      </div>
      <div className="layer-head">
        <span>
          图层 <em className="count">{layers.length}</em>
        </span>
        <input
          type="search"
          data-testid="paint-layer-filter"
          value={filter}
          placeholder="筛选图层…"
          spellCheck={false}
          onChange={(event) => setFilter(event.target.value)}
        />
      </div>
      <ul className="layer-list" data-testid="paint-parts">
        {skelShown ? (
          <SkeletonLayerRow
            count={bones.length}
            visible={props.bonesVisible}
            on={props.bone !== null}
            onPick={() => { if (rootBone !== null) props.onPickBone(rootBone); }}
            onToggleVisible={props.onToggleBones}
          />
        ) : null}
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
        {query === '' && shownCount === 0 ? <li className="layer-empty">这份素材没有层</li> : null}
        {query !== '' && shownCount === 0 ? <li className="layer-empty">{`没有匹配「${filter.trim()}」的图层`}</li> : null}
      </ul>
      <div className="layer-tools">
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
      </div>
    </>
  );
}
