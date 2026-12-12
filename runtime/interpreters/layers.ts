// B8k · 图层的读取：`layers` 数组是整层 z（底→顶），`parts` 数组是层内前后。
//
// 旧 `proto.json` 没有 `layers`：这里统一折成单个默认层，渲染/侧栏都能读；
// 新写入的部件由 `fig-part.ts` 的 `addPartOf` 补 `part.layer` 与 `layers`，不在加载期改磁盘。
import type { FigProto, Layer, Part } from '../../contract/schema/fig.ts';

export const DEFAULT_LAYER_ID = 'layer1';
const DEFAULT_LAYER: Layer = { id: DEFAULT_LAYER_ID, name: '图层 1' };

/** 文件里的层；旧文件没有就返回单默认层。数组顺序就是整层 z（底→顶）。 */
export function layersOf(proto: FigProto): readonly Layer[] {
  return proto.layers !== undefined && proto.layers.length > 0 ? proto.layers : [DEFAULT_LAYER];
}

/** 部件属于哪一层；旧文件没有 `part.layer` 时归默认层。 */
export function layerIdOf(proto: FigProto, part: Part): string {
  return part.layer ?? layersOf(proto)[0]?.id ?? DEFAULT_LAYER_ID;
}

/** 某一层的部件，保留 `parts` 数组顺序（层内前后）。 */
export function partsOfLayer(proto: FigProto, layerId: string): readonly Part[] {
  return proto.parts.filter((part) => layerIdOf(proto, part) === layerId);
}

/** 渲染顺序：先按层序，再按层内部件顺序；隐藏层整层跳过。 */
export function orderedPartsOf(proto: FigProto): readonly Part[] {
  return layersOf(proto)
    .filter((layer) => layer.visible !== false)
    .flatMap((layer) => partsOfLayer(proto, layer.id));
}

/** 给新部件用的层：已有层就落到第一层，旧文件就补一个默认层。 */
export function layerSeedOf(proto: FigProto): { readonly layers: Layer[]; readonly id: string } {
  if (proto.layers !== undefined && proto.layers.length > 0) {
    return { layers: proto.layers, id: proto.layers[0]!.id };
  }
  return { layers: [DEFAULT_LAYER], id: DEFAULT_LAYER_ID };
}
