// PAINTLAB 参考图层操作面：只读涂层表 + 待放图 / 框定 / 改框（全走 PaintState 里同一条 refs / onLayer 链）。
import { layersOf, partsOfLayer } from '../../../runtime/interpreters/layers.ts';
import { isRefLayer } from '../../../runtime/interpreters/layer-kinds.ts';
import type { PaintState } from '../hooks/usePaintState.ts';
import type { PaintLab, PaintLabRef } from '../paint-lab.ts';
import { figProtoOf } from './paint-lab-snapshot.ts';

function refsSnapshot(paint: PaintState): readonly PaintLabRef[] {
  const proto = figProtoOf(paint);
  if (proto === null) return [];
  return layersOf(proto).map((layer): PaintLabRef => {
    const ref = isRefLayer(layer) ? layer.ref : null;
    return {
      id: layer.id,
      name: layer.name ?? layer.id,
      kind: ref === null ? 'paint' : 'ref',
      visible: layer.visible !== false,
      locked: layer.locked === true,
      opacity: layer.opacity ?? 1,
      parts: partsOfLayer(proto, layer.id).length,
      active: paint.layer === layer.id,
      src: ref?.src ?? null,
      fileName: ref?.name ?? null,
      w: ref?.w ?? null,
      h: ref?.h ?? null,
      box: ref === null ? null : { ...ref.box },
    };
  });
}

export function refOps(paint: PaintState): Pick<PaintLab, 'refs' | 'refPending' | 'refPlace' | 'refBox'> {
  return {
    refs: () => refsSnapshot(paint),
    refPending: () => {
      const pending = paint.refs.pending;
      return pending === null ? null : { name: pending.name, w: pending.w, h: pending.h };
    },
    refPlace: (box) => paint.refs.place(box),
    refBox: (layerId, box) => paint.refs.updateBox(layerId, box),
  };
}