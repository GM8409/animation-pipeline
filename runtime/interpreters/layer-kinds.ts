// 图层种类判定：paint = 普通绘画层，ref = 参考图层（只有图片，不放部件）。
// 单独成文件是为了让 runtime / host 都只认这一份口径，不再各写 `layers[0]` 猜测。
import type { Layer, RefLayer } from '../../contract/schema/fig-layer.ts';

type LayerHost = { readonly layers?: readonly Layer[] };

export function isRefLayer(layer: Layer | null | undefined): layer is RefLayer {
  return layer !== null && layer !== undefined && layer.kind === 'ref' && layer.ref !== undefined;
}

export function isPaintLayer(layer: Layer): boolean {
  return layer.kind !== 'ref';
}

export function paintLayersOf(proto: LayerHost): readonly Layer[] {
  return (proto.layers ?? []).filter(isPaintLayer);
}

export function refLayersOf(proto: LayerHost): readonly RefLayer[] {
  return (proto.layers ?? []).filter(isRefLayer);
}

export function refLayerOf(proto: LayerHost, id: string | null | undefined): RefLayer | null {
  if (id === null || id === undefined) return null;
  const layer = (proto.layers ?? []).find((item) => item.id === id);
  return isRefLayer(layer) ? layer : null;
}

/** 缺省落件的绘画层：第一层非参考层（层序上最底那层绘画层）。 */
export function defaultPaintLayerIdOf(proto: LayerHost): string | null {
  const paint = paintLayersOf(proto)[0];
  return paint?.id ?? null;
}

/** 把“用户选中的层”收成合法的绘画层 id：参考层 / 不存在的层回退到缺省绘画层。 */
export function paintLayerIdOf(proto: LayerHost, id: string | null | undefined): string | null {
  if (id !== null && id !== undefined) {
    const layer = (proto.layers ?? []).find((item) => item.id === id);
    if (layer !== undefined && isPaintLayer(layer)) return layer.id;
  }
  return defaultPaintLayerIdOf(proto);
}

/** 当前选中的参考层（选中普通层 / 不存在 = null）。 */
export function selectedRefLayerOf(proto: LayerHost, id: string | null | undefined): RefLayer | null {
  return refLayerOf(proto, id);
}