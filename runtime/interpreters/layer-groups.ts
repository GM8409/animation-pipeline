// B8n · 图层组合的读取与选择集展开（draw 的 `layer.groups`）。
//
// 组合只是"同层成员的集合"，不改变渲染、不改变几何；它的第一个用处是选择：
// 点任一成员时，界面把整组一起选中。这里只放纯查询，不写盘。
import type { FigProto, Layer, LayerGroup } from '../../contract/schema/fig.ts';
import { layersOf } from './layers.ts';

export interface LayerGroupRef {
  readonly layer: Layer;
  readonly group: LayerGroup;
}

/** 所有层的组合，按层序、组内顺序展开。 */
export function groupsOf(proto: FigProto): readonly LayerGroupRef[] {
  return layersOf(proto).flatMap((layer) => (layer.groups ?? []).map((group) => ({ layer, group })));
}

/** 一块部件所在的组合；不在任何组合里返回 null。 */
export function groupOfPart(proto: FigProto, part: string): LayerGroupRef | null {
  return groupsOf(proto).find((ref) => ref.group.shapeIds.includes(part)) ?? null;
}

/** 把选中 id 扩成整组：组内任一成员出现，就把该组所有成员并进来；顺序按输入 + 组内顺序。 */
export function expandGroupIdsOf(proto: FigProto, ids: readonly string[]): readonly string[] {
  const out = [...new Set(ids)];
  for (const ref of groupsOf(proto)) {
    if (!ref.group.shapeIds.some((id) => out.includes(id))) continue;
    for (const id of ref.group.shapeIds) if (!out.includes(id)) out.push(id);
  }
  return out;
}

/**
 * 删件后的组合清理：成员已不存在的组、掉到 1 人的组、跨层的脏成员都清掉。
 *
 * 这是写盘前的兜底，不是加载期的宽容：schema 仍要求组合成员真实存在且同层；
 * 删除 / 移动部件后没有这一步，整份 proto 会被 `assertFig` 拒写。
 */
export function pruneGroupsOf(proto: FigProto): FigProto {
  if (proto.layers === undefined || proto.layers.length === 0) return proto;
  const layerOf = new Map(proto.parts.map((part) => [part.id, part.layer]));
  let touched = false;
  const layers = proto.layers.map((layer) => {
    if (layer.groups === undefined) return layer;
    const groups = layer.groups
      .map((group) => ({
        ...group,
        shapeIds: group.shapeIds.filter((id) => layerOf.get(id) === layer.id),
      }))
      .filter((group) => group.shapeIds.length >= 2);
    touched = true;
    return groups.length === 0 ? { ...layer, groups: undefined } : { ...layer, groups };
  });
  return touched ? { ...proto, layers } : proto;
}
