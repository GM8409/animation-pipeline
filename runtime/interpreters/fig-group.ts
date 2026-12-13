// B8n · 对象态组合 / 解组（draw 的 `groupSelection` / `ungroupSelection`）。
//
// 组合是图层上的成员集合：同层、至少 2 件、层未锁定；不碰几何、不碰骨。
// 解组只删组，不删成员；选择收敛到每组第一个成员（draw 同一条）。
import type { FigProto, Layer, LayerGroup, Part } from '../../contract/schema/fig.ts';
import { layerIdOf, layersOf, normalizedLayersOf } from './layers.ts';
import { groupsOf, pruneGroupsOf } from './layer-groups.ts';

export type GroupEdit =
  | { readonly k: 'group'; readonly parts: readonly string[] }
  | { readonly k: 'ungroup'; readonly parts: readonly string[] };

interface GroupResult {
  readonly proto: FigProto;
  /** 解组后应收敛到的成员：每组第一个成员；组合返回选中件本身。 */
  readonly select: readonly string[];
}

function selectedPartsOf(proto: FigProto, ids: readonly string[], checkLock = true): readonly Part[] {
  const unique = [...new Set(ids)];
  if (unique.length === 0) throw new Error('先选择要组合的实例');
  const parts = unique.map((id) => {
    const part = proto.parts.find((item) => item.id === id);
    if (part === undefined) throw new Error(`原型里没有部件 "${id}"`);
    return part;
  });
  if (!checkLock) return parts;
  const locked = new Set(layersOf(proto).filter((layer) => layer.locked).map((layer) => layer.id));
  const hit = parts.find((part) => locked.has(layerIdOf(proto, part)));
  if (hit !== undefined) throw new Error(`部件 "${hit.id}" 所在图层已锁定，请先解锁`);
  return parts;
}

function freshGroupId(all: readonly LayerGroup[]): string {
  const taken = new Set(all.map((group) => group.id));
  for (let n = 1; ; n += 1) {
    const id = `group${n}`;
    if (!taken.has(id)) return id;
  }
}

function freshGroupName(all: readonly LayerGroup[]): string {
  const used = new Set(all.map((group) => group.name));
  for (let n = 1; ; n += 1) {
    const name = `组合 ${n}`;
    if (!used.has(name)) return name;
  }
}

export function groupEditOf(proto: FigProto, edit: GroupEdit): GroupResult {
  const parts = selectedPartsOf(proto, edit.parts, edit.k !== 'ungroup');
  const base = normalizedLayersOf(proto);
  const id = edit.parts[0]!;
  const first = base.parts.find((part) => part.id === id)!;
  const layerId = layerIdOf(proto, first);

  if (edit.k === 'ungroup') {
    const refs = groupsOf(proto);
    const hit = refs.filter((ref) => ref.group.shapeIds.some((member) => edit.parts.includes(member)));
    if (hit.length === 0) throw new Error('选中的实例不在任何组合里');
    // draw 的 `ungroupSelectionView`：部分在组里、部分不在时整批拒，避免“只解一半”。
    if (hit.reduce((sum, ref) => sum + ref.group.shapeIds.filter((member) => edit.parts.includes(member)).length, 0) !== parts.length) {
      throw new Error('选中的实例不都在组合里：先只选中同一个组合的成员');
    }
    const drop = new Set(hit.map((ref) => ref.group.id));
    const layers = base.layers.map((layer) =>
      layer.groups === undefined
        ? layer
        : { ...layer, groups: layer.groups.filter((group) => !drop.has(group.id)) },
    );
    return {
      proto: pruneGroupsOf({ ...proto, layers, parts: [...base.parts] }),
      select: hit.map((ref) => ref.group.shapeIds[0]!),
    };
  }

  if (parts.length < 2) throw new Error('组合至少需要 2 个实例');
  const sameLayer = parts.every((part) => layerIdOf(proto, part) === layerId);
  if (!sameLayer) throw new Error('组合只支持同一图层内的实例');

  const selected = new Set(edit.parts);
  const cleaned = base.layers.map((layer) => {
    if (layer.groups === undefined) return layer;
    const groups = layer.groups
      .map((group) => ({ ...group, shapeIds: group.shapeIds.filter((member) => !selected.has(member)) }))
      .filter((group) => group.shapeIds.length >= 2);
    return groups.length === 0 ? { ...layer, groups: undefined } : { ...layer, groups };
  });
  const ordered = base.parts.filter((part) => selected.has(part.id)).map((part) => part.id);
  // 名字 / id 从「清理后的组」里取：旧组解散后，「组合 1」可以马上被新组复用（draw 实机同）。
  const remaining = cleaned.flatMap((layer) => layer.groups ?? []);
  const group: LayerGroup = { id: freshGroupId(remaining), name: freshGroupName(remaining), shapeIds: ordered };
  const layers = cleaned.map((layer): Layer => layer.id === layerId
    ? { ...layer, groups: [...(layer.groups ?? []), group] }
    : layer);
  return { proto: pruneGroupsOf({ ...proto, layers, parts: [...base.parts] }), select: ordered };
}

