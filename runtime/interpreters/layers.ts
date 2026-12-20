// B8k · 图层的读取：`layers` 数组是整层 z（底→顶），`parts` 数组是层内前后。
//
// 2026-12-13 起 `layers` 是 schema 必填（至少一层）：旧 `proto.json` 已迁到新形状，
// 读侧不再兜"没有 layers 就折单默认层"。`part.layer` 仍可缺，读侧归第一层，新写入必带。
import type { Box } from '../../contract/types.ts';
import type { FigProto, Layer, Part } from '../../contract/schema/fig.ts';
import type { RefLayerData } from '../../contract/schema/fig-layer.ts';
import { defaultPaintLayerIdOf, isRefLayer, paintLayersOf } from './layer-kinds.ts';

export const DEFAULT_LAYER_ID = 'layer1';
const DEFAULT_LAYER: Layer = { id: DEFAULT_LAYER_ID, name: '图层 1' };

/** 文件里的层；数组顺序就是整层 z（底→顶）。schema 已保证非空（可能含参考层）。 */
export function layersOf(proto: FigProto): readonly Layer[] {
  return proto.layers;
}

/** 部件属于哪一层；旧部件没有 `part.layer` 时归最底的那个绘画层（跳过参考层）。 */
export function layerIdOf(proto: FigProto, part: Part): string {
  return part.layer ?? defaultPaintLayerIdOf(proto) ?? DEFAULT_LAYER_ID;
}

/** 某一层的部件，保留 `parts` 数组顺序（层内前后）；参考层没有部件，恒空。 */
export function partsOfLayer(proto: FigProto, layerId: string): readonly Part[] {
  if (isRefLayer(proto.layers.find((layer) => layer.id === layerId))) return [];
  return proto.parts.filter((part) => layerIdOf(proto, part) === layerId);
}

/** 渲染顺序：先按层序，再按层内部件顺序；隐藏层整层跳过，参考层跳过（只由绘画台底图通道绘制）。 */
export function orderedPartsOf(proto: FigProto): readonly Part[] {
  return layersOf(proto)
    .filter((layer) => !isRefLayer(layer) && layer.visible !== false)
    .flatMap((layer) => partsOfLayer(proto, layer.id))
    .filter((part) => part.visible !== false);
}

/**
 * 写盘前的归一：只给旧部件补 `part.layer`（`layers` 已是 schema 必填，不再兜默认层）。
 * 只在新写入 / 层操作时调用，不在加载期改磁盘。
 */
export function normalizedLayersOf(proto: FigProto): { readonly layers: Layer[]; readonly parts: readonly Part[] } {
  const layers = [...proto.layers];
  const first = defaultPaintLayerIdOf(proto) ?? layers[0]!.id;
  return {
    layers,
    parts: proto.parts.map((part) => (part.layer === undefined ? { ...part, layer: first } : part)),
  };
}

/** 图层操作：只在绘画台调用，返回的新原型由 `write.mjs` 的 schema 再校验。 */
export type LayerEdit =
  | { readonly k: 'layerAdd'; readonly name?: string }
  /** 新增参考图层（图片 + 世界框）；默认 locked:true，层序追加到顶层。 */
  | { readonly k: 'layerAddRef'; readonly ref: RefLayerData; readonly name?: string }
  /** 改参考图层的世界框（画布拖框移动 / 拖角缩放后落盘）。 */
  | { readonly k: 'refBox'; readonly layer: string; readonly box: Box }
  | { readonly k: 'layerDup'; readonly layer: string }
  | { readonly k: 'layerDelete'; readonly layer: string }
  | { readonly k: 'layerMove'; readonly layer: string; readonly to: number }
  | { readonly k: 'layerVisible'; readonly layer: string; readonly visible: boolean }
  | { readonly k: 'layerLock'; readonly layer: string; readonly locked: boolean }
  /** 整层批量（M3-02）：一次改所有层，一次编辑一步撤销。 */
  | { readonly k: 'layersVisible'; readonly visible: boolean }
  | { readonly k: 'layersLock'; readonly locked: boolean }
  /** 整层不透明度（M3-03）：0–1，越界夹取；只乘渲染 alpha。 */
  | { readonly k: 'layerOpacity'; readonly layer: string; readonly opacity: number }
  | { readonly k: 'layerRename'; readonly layer: string; readonly name: string }
  | { readonly k: 'partLayer'; readonly part: string; readonly layer: string }
  /** 迁入实例（M3-04，抄 draw `pullShapeToLayer`）：命中件在组合里就整组搬，组合记录跟着走。 */
  | { readonly k: 'partPull'; readonly part: string; readonly layer: string }
  /** 实例行拖动（M3-05，抄 draw `moveShapeToLayer`）：`at` 是**去掉自己之后**目标层 z 序的下标（0 = 最底）。 */
  | { readonly k: 'partMove'; readonly part: string; readonly layer: string; readonly at: number }
  | { readonly k: 'partVisible'; readonly part: string; readonly visible: boolean };

interface LayerEditResult {
  readonly proto: FigProto;
  /** 新加 / 复制的层 id；其余编辑返回被操作的层 id。 */
  readonly layer: string | null;
}

/** LayerEdit 的全部 k：`Record` 强制与联合逐键对齐，漏写 / 多写直接编译报错；分派与测试都从这张表派生。 */
const LAYER_EDIT_KEYS: Record<LayerEdit['k'], true> = {
  layerAdd: true, layerAddRef: true, refBox: true, layerDup: true, layerDelete: true, layerMove: true,
  layerVisible: true, layerLock: true, layersVisible: true, layersLock: true, layerOpacity: true,
  layerRename: true, partLayer: true, partPull: true, partMove: true, partVisible: true,
};
const LAYER_EDIT_KIND_SET: ReadonlySet<string> = new Set(Object.keys(LAYER_EDIT_KEYS));

/** 给 `figEdit` 分派用：只看 `k`，不改其他编辑的窄化。 */
export function isLayerEdit(edit: { readonly k: string }): edit is LayerEdit {
  return LAYER_EDIT_KIND_SET.has(edit.k);
}

function freshLayerId(layers: readonly Layer[]): string {
  const taken = new Set(layers.map((layer) => layer.id));
  for (let n = layers.length + 1; ; n += 1) {
    const id = `layer${n}`;
    if (!taken.has(id)) return id;
  }
}

function freshPartId(parts: readonly Part[]): string {
  const taken = new Set(parts.map((part) => part.id));
  for (let n = 1; ; n += 1) {
    const id = `part${n}`;
    if (!taken.has(id)) return id;
  }
}

function layerAt(layers: readonly Layer[], id: string): Layer | null {
  return layers.find((layer) => layer.id === id) ?? null;
}

/** 复制一层：部件换新 id、组 id 重映射、组名带副本后缀；源层不动。 */
function duplicateLayerOf(
  proto: FigProto,
  base: ReturnType<typeof normalizedLayersOf>,
  layers: Layer[],
  sourceId: string,
): LayerEditResult {
  const at = layers.findIndex((layer) => layer.id === sourceId);
  if (at < 0) throw new Error(`没有图层 "${sourceId}"`);
  const source = layers[at]!;
  const id = freshLayerId(layers);
  const usedGroups = new Set(layers.flatMap((item) => item.groups ?? []).map((group) => group.id));
  const first = defaultPaintLayerIdOf(proto) ?? layers[0]!.id;
  const members = source.kind === 'ref' ? [] : base.parts.filter((part) => (part.layer ?? first) === source.id);
  const taken = [...base.parts];
  const idMap = new Map<string, string>();
  const copied = members.map((part) => {
    const nextId = freshPartId(taken);
    idMap.set(part.id, nextId);
    const next = { ...part, id: nextId, layer: id, box: { ...part.box }, paint: { ...part.paint } };
    taken.push(next);
    return next;
  });
  const groups = (source.groups ?? [])
    .map((group) => {
      let n = 1;
      while (usedGroups.has(`group${n}`)) n += 1;
      const groupId = `group${n}`;
      usedGroups.add(groupId);
      const shapeIds = group.shapeIds.map((member) => idMap.get(member) ?? '').filter((member) => member !== '');
      return { ...group, id: groupId, name: `${group.name.slice(0, 21)} 副本`, shapeIds };
    })
    .filter((group) => group.shapeIds.length >= 2);
  const baseName = source.name ?? source.id;
  const suffixName = `${baseName} 副本`;
  const copyName = suffixName.length <= 24 ? suffixName : `${baseName.slice(0, 21)} 副本`;
  const refCopy: RefLayerData | undefined = source.ref === undefined
    ? undefined
    : { ...source.ref, box: { ...source.ref.box }, ...(source.ref.crop === undefined ? {} : { crop: { ...source.ref.crop } }) };
  const copy: Layer = {
    ...source,
    id,
    name: copyName,
    ...(refCopy === undefined ? {} : { ref: refCopy }),
    ...(groups.length === 0 ? { groups: undefined } : { groups }),
  };
  layers.splice(at + 1, 0, copy);
  return { proto: { ...proto, layers, parts: [...base.parts, ...copied] }, layer: id };
}

/** 迁入实例（M3-04，draw `pullShapeToLayer` 同口径）：源层 / 目标层都不能锁；
 *  命中件在组合里就整组搬，组合记录跟着走；搬进来的件排到 `parts` 末尾（目标层内最上面）。 */
function pullPartOf(
  proto: FigProto,
  base: ReturnType<typeof normalizedLayersOf>,
  layers: Layer[],
  partId: string,
  dstId: string,
): LayerEditResult {
  const hit = base.parts.find((part) => part.id === partId);
  if (hit === undefined) throw new Error(`没有部件 "${partId}"`);
  const first = defaultPaintLayerIdOf(proto) ?? layers[0]!.id;
  const srcId = hit.layer ?? first;
  const src = layers.find((layer) => layer.id === srcId);
  const dst = layers.find((layer) => layer.id === dstId);
  if (src === undefined || dst === undefined) throw new Error(`没有图层 "${dstId}"`);
  if (isRefLayer(src) || isRefLayer(dst)) throw new Error('参考图层只放图片，不能迁入或迁出部件');
  if (src.id === dst.id) throw new Error(`已经在「${dst.name ?? dst.id}」图层里了`);
  if (src.locked === true) throw new Error(`源图层「${src.name ?? src.id}」已锁定：先解锁再迁入`);
  if (dst.locked === true) throw new Error(`目标图层「${dst.name ?? dst.id}」已锁定：先解锁再迁入`);
  const group = (src.groups ?? []).find((item) => item.shapeIds.includes(partId)) ?? null;
  const ids = new Set<string>(group === null ? [partId] : group.shapeIds);
  const moved = base.parts.filter((part) => ids.has(part.id));
  if (moved.length === 0) throw new Error(`部件 "${partId}" 不在可迁出的图层里`);
  const rest = base.parts.filter((part) => !ids.has(part.id));
  const next = layers.map((layer) => {
    if (layer.id === src.id) {
      if (group === null) return layer;
      return { ...layer, groups: (layer.groups ?? []).filter((item) => item.id !== group.id) };
    }
    if (layer.id !== dst.id) return layer;
    if (group === null) return layer;
    return { ...layer, groups: [...(layer.groups ?? []), group] };
  });
  return {
    proto: { ...proto, layers: next, parts: [...rest, ...moved.map((part) => ({ ...part, layer: dst.id }))] },
    layer: dst.id,
  };
}

/** 实例行拖动（M3-05，draw `moveShapeToLayer` 同口径）：同层换序 / 跨层搬件（搬走即解组）；
 *  `at` 是**去掉自己之后**目标层 z 序下标（0 = 最底），越界夹取。部件的全局槽位按目标层顺序重排。 */
function movePartOf(
  proto: FigProto,
  base: ReturnType<typeof normalizedLayersOf>,
  layers: Layer[],
  partId: string,
  dstId: string,
  atIndex: number,
): LayerEditResult {
  const hit = base.parts.find((part) => part.id === partId);
  if (hit === undefined) throw new Error(`没有部件 "${partId}"`);
  const first = defaultPaintLayerIdOf(proto) ?? layers[0]!.id;
  const srcId = hit.layer ?? first;
  const src = layers.find((layer) => layer.id === srcId);
  const dst = layers.find((layer) => layer.id === dstId);
  if (src === undefined || dst === undefined) throw new Error(`没有图层 "${dstId}"`);
  if (isRefLayer(src) || isRefLayer(dst)) throw new Error('参考图层只放图片，不能拖入或拖出部件');
  if (src.locked === true) throw new Error(`源图层「${src.name ?? src.id}」已锁定：先解锁再拖`);
  if (dst.locked === true) throw new Error(`目标图层「${dst.name ?? dst.id}」已锁定：先解锁再拖`);
  const order = base.parts.filter((part) => (part.layer ?? first) === dstId).map((part) => part.id).filter((id) => id !== partId);
  const at = Math.min(order.length, Math.max(0, Math.trunc(atIndex)));
  order.splice(at, 0, partId);
  const same = srcId === dstId;
  const nextLayers = same ? layers : layers.map((layer) => {
    if (layer.id !== srcId) return layer;
    const groups = (layer.groups ?? [])
      .map((group) => ({ ...group, shapeIds: group.shapeIds.filter((id) => id !== partId) }))
      .filter((group) => group.shapeIds.length >= 2);
    return { ...layer, groups };
  });
  // 目标层原有的槽位逐个换成新顺序里的下一件（跨层搬时原记录直接删掉）；
  // 目标层原来没有件 / 落到末尾时，剩下的件接在 `parts` 尾部。
  const byId = new Map(base.parts.map((part) => [part.id, part] as const));
  const anchors = base.parts.filter((part) => (part.layer ?? first) === dstId && part.id !== partId).map((part) => part.id);
  const queue = [...order];
  const parts = [];
  for (const part of base.parts) {
    if (anchors.includes(part.id)) {
      parts.push({ ...byId.get(queue.shift()!)!, layer: dstId });
      continue;
    }
    if (part.id !== partId) parts.push(part);
  }
  for (const id of queue) parts.push({ ...byId.get(id)!, layer: dstId });
  return { proto: { ...proto, layers: nextLayers, parts }, layer: dstId };
}

/** 图层编辑的纯函数入口；不做 schema 校验（`commitProto` 会对整份文档再跑）。 */
export function layerEditOf(proto: FigProto, edit: LayerEdit): LayerEditResult {
  const base = normalizedLayersOf(proto);
  const layers = [...base.layers];

  if (edit.k === 'layerAdd') {
    const id = freshLayerId(layers);
    const layer: Layer = { id, name: edit.name ?? `图层 ${layers.length + 1}` };
    return { proto: { ...proto, layers: [...layers, layer], parts: [...base.parts] }, layer: id };
  }

  if (edit.k === 'layerAddRef') {
    const id = freshLayerId(layers);
    const refCopy: RefLayerData = {
      ...edit.ref,
      box: { ...edit.ref.box },
      ...(edit.ref.crop === undefined ? {} : { crop: { ...edit.ref.crop } }),
    };
    const layer: Layer = { id, name: edit.name ?? `参考图 ${layers.length + 1}`, locked: true, kind: 'ref', ref: refCopy };
    return { proto: { ...proto, layers: [...layers, layer], parts: [...base.parts] }, layer: id };
  }

  if (edit.k === 'refBox') {
    const at = layers.findIndex((layer) => layer.id === edit.layer);
    if (at < 0) throw new Error(`没有图层 "${edit.layer}"`);
    const cur = layers[at]!;
    if (!isRefLayer(cur)) throw new Error(`图层 "${edit.layer}" 不是参考图层，不能改参考框`);
    if (!(edit.box.w > 0) || !(edit.box.h > 0)) throw new Error('参考框的宽高必须大于 0');
    layers[at] = { ...cur, ref: { ...cur.ref, box: { ...edit.box } } };
    return { proto: { ...proto, layers, parts: [...base.parts] }, layer: edit.layer };
  }

  if (edit.k === 'layerDup') return duplicateLayerOf(proto, base, layers, edit.layer);

  if (edit.k === 'layerDelete') {
    const target = layerAt(layers, edit.layer);
    if (target === null) throw new Error(`没有图层 "${edit.layer}"`);
    if (!isRefLayer(target) && paintLayersOf(proto).length <= 1) {
      throw new Error('至少保留一层绘画图层：删掉最后一个绘画层就没有落件空间了');
    }
    const first = defaultPaintLayerIdOf(proto) ?? layers[0]!.id;
    return {
      proto: { ...proto, layers: layers.filter((layer) => layer.id !== edit.layer), parts: base.parts.filter((part) => (part.layer ?? first) !== edit.layer) },
      layer: null,
    };
  }

  if (edit.k === 'layerMove') {
    const from = layers.findIndex((layer) => layer.id === edit.layer);
    if (from < 0) throw new Error(`没有图层 "${edit.layer}"`);
    const to = Math.min(layers.length - 1, Math.max(0, Math.trunc(edit.to)));
    if (to !== from) {
      const [moved] = layers.splice(from, 1);
      layers.splice(to, 0, moved!);
    }
    return { proto: { ...proto, layers, parts: [...base.parts] }, layer: edit.layer };
  }

  if (edit.k === 'partLayer') {
    const targetLayer = layerAt(layers, edit.layer);
    if (targetLayer === null) throw new Error(`没有图层 "${edit.layer}"`);
    if (isRefLayer(targetLayer)) throw new Error('参考图层只放图片，不能放进部件');
    if (!base.parts.some((part) => part.id === edit.part)) throw new Error(`没有部件 "${edit.part}"`);
    if (layers.some((layer) => (layer.groups ?? []).some((group) => group.shapeIds.includes(edit.part)))) {
      throw new Error(`部件 "${edit.part}" 在组合里：先解组再换层`);
    }
    const moved = base.parts.find((part) => part.id === edit.part)!;
    const parts = base.parts.filter((part) => part.id !== edit.part);
    parts.push({ ...moved, layer: edit.layer });
    return { proto: { ...proto, layers, parts }, layer: edit.layer };
  }

  if (edit.k === 'partPull') return pullPartOf(proto, base, layers, edit.part, edit.layer);

  if (edit.k === 'partMove') return movePartOf(proto, base, layers, edit.part, edit.layer, edit.at);

  if (edit.k === 'partVisible') {
    const part = base.parts.find((item) => item.id === edit.part);
    if (part === undefined) throw new Error(`没有部件 "${edit.part}"`);
    return {
      proto: { ...proto, layers, parts: base.parts.map((item) => (item.id === edit.part ? { ...item, visible: edit.visible } : item)) },
      layer: part.layer ?? defaultPaintLayerIdOf(proto) ?? layers[0]!.id,
    };
  }

  if (edit.k === 'layersVisible' || edit.k === 'layersLock') {
    const next = layers.map((layer) => (edit.k === 'layersVisible' ? { ...layer, visible: edit.visible } : { ...layer, locked: edit.locked }));
    return { proto: { ...proto, layers: next, parts: [...base.parts] }, layer: null };
  }

  const at = layers.findIndex((layer) => layer.id === edit.layer);
  if (at < 0) throw new Error(`没有图层 "${edit.layer}"`);
  if (edit.k === 'layerOpacity') {
    layers[at] = { ...layers[at]!, opacity: Math.min(1, Math.max(0, edit.opacity)) };
    return { proto: { ...proto, layers, parts: [...base.parts] }, layer: edit.layer };
  }
  if (edit.k === 'layerRename') {
    const name = edit.name.trim();
    if (name === '') throw new Error('图层名不能为空');
    layers[at] = { ...layers[at]!, name };
  } else if (edit.k === 'layerVisible') {
    layers[at] = { ...layers[at]!, visible: edit.visible };
  } else {
    layers[at] = { ...layers[at]!, locked: edit.locked };
  }
  return { proto: { ...proto, layers, parts: [...base.parts] }, layer: edit.layer };
}
