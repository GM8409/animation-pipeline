// B8m · 对象态的层内顺序与复制：draw 的 `reorderSelection` / `duplicateSelection`。
//
// 这两个动作只改 `parts` 数组的先后与副本，不碰骨、不碰图层容器本身：
// - 重排：选中件在各自图层内移到头（底）或尾（顶），其余件相对顺序不动；
// - 复制：原位插到源件后一位，id / 名称新生成；镜像复制只翻几何点，不做骨树复制。
//
// 绑定件的镜像在 `mirrorPartOf` 里直接拒绝：我们的点是骨局部坐标，翻点但保留
// `binds / wts` 会让多骨权重和新点位错配；draw 的 world-shape 没有这个问题。
import type { Box } from '../../contract/types.ts';
import type { FigProto, Part } from '../../contract/schema/fig.ts';
import { layerIdOf, layersOf, normalizedLayersOf } from './layers.ts';
import { meshBoxOf } from './fig-shape.ts';
import { partAbilitiesOf, partPointsOf } from './part-kind.ts';
import round4 from '../round.ts';

export type OrderEdit =
  /** 同层置顶 / 置底：`top` = 层内数组尾，`bottom` = 层内数组头。 */
  | { readonly k: 'reorder'; readonly parts: readonly string[]; readonly where: 'top' | 'bottom' }
  /** 复制 / 镜像复制几何实例；`mirror` 只翻点，不复制骨树。 */
  | { readonly k: 'duplicate'; readonly parts: readonly string[]; readonly mirror?: boolean };

interface OrderResult {
  readonly proto: FigProto;
  /** 复制出来的新实例 id（按源件顺序）；重排返回空数组。 */
  readonly created: readonly string[];
}

function targetPartsOf(proto: FigProto, ids: readonly string[]): readonly Part[] {
  const unique = [...new Set(ids)];
  if (unique.length === 0) throw new Error('先选择要操作的实例');
  const parts = unique.map((id) => {
    const part = proto.parts.find((item) => item.id === id);
    if (part === undefined) throw new Error(`原型里没有部件 "${id}"`);
    return part;
  });
  const locked = new Set(layersOf(proto).filter((layer) => layer.locked).map((layer) => layer.id));
  const hit = parts.find((part) => locked.has(layerIdOf(proto, part)));
  if (hit !== undefined) throw new Error(`部件 "${hit.id}" 所在图层已锁定，请先解锁`);
  return parts;
}

/** 选中件按图层分组，层内移到头 / 尾；`parts` 的其他槽位保持原层归属。 */
function reorderOf(proto: FigProto, edit: Extract<OrderEdit, { k: 'reorder' }>): FigProto {
  const picked = new Set(targetPartsOf(proto, edit.parts).map((part) => part.id));
  const base = normalizedLayersOf(proto);
  const order = [...base.parts];
  for (const layer of base.layers) {
    const slots: number[] = [];
    order.forEach((part, index) => {
      if ((part.layer ?? base.layers[0]!.id) === layer.id) slots.push(index);
    });
    const members = slots.map((index) => order[index]!);
    const moving = members.filter((part) => picked.has(part.id));
    const rest = members.filter((part) => !picked.has(part.id));
    const next = edit.where === 'top' ? [...rest, ...moving] : [...moving, ...rest];
    slots.forEach((slot, i) => {
      order[slot] = next[i]!;
    });
  }
  return { ...proto, layers: base.layers, parts: order };
}

/** 新 id：沿用 `partN` 的空位，不碰已有 id（draw 的 `uid('s')` 同义）。 */
export function freshPartId(taken: Set<string>): string {
  for (let n = 1; ; n += 1) {
    const id = `part${n}`;
    if (!taken.has(id)) {
      taken.add(id);
      return id;
    }
  }
}

/** draw 的 `freshName`：末尾数字 +1，撞名继续加；没数字就从「名字2」起。 */
function freshName(base: string, used: Set<string>): string {
  const match = /^(.*?)(\d+)$/.exec(base);
  const prefix = match ? match[1]! : base;
  let n = match ? parseInt(match[2]!, 10) : 1;
  for (;;) {
    n += 1;
    const suffix = String(n);
    const head = prefix.slice(0, Math.max(0, 24 - suffix.length));
    const name = `${head}${suffix}`;
    if (name !== '' && !used.has(name)) {
      used.add(name);
      return name;
    }
  }
}

/** 只翻点、不碰绑定：有骨 / 有 binds / 有 wts 的部件直接拒（见文件头）。 */
function mirrorPartOf(part: Part, box: Box): Part {
  if (part.bone !== undefined || (part.binds?.length ?? 0) > 0 || (part.wts?.length ?? 0) > 0) {
    throw new Error(`部件 "${part.id}" 已绑定骨，镜像复制暂不支持：先解绑再镜像`);
  }
  const caps = partAbilitiesOf(part);
  if (!caps.mesh) {
    throw new Error(caps.rebox
      ? `部件 "${part.id}" 不是几何实例，镜像复制只对几何实例开放`
      : `部件 "${part.id}" 是 path 画法，镜像复制暂不支持`);
  }
  const points = partPointsOf(part);
  if (points === undefined) return { ...part, box: { ...box } };
  const paint = part.paint as Extract<Part['paint'], { type: 'shape' }>;

  const pivot = part.pivot ?? [box.x + box.w / 2, box.y + box.h / 2];
  const rad = ((part.rot ?? 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const toWorld = (x: number, y: number): [number, number] => {
    const dx = x - pivot[0]!;
    const dy = y - pivot[1]!;
    return [pivot[0]! + dx * cos - dy * sin, pivot[1]! + dx * sin + dy * cos];
  };
  const toLocal = (x: number, y: number): [number, number] => {
    const dx = x - pivot[0]!;
    const dy = y - pivot[1]!;
    return [pivot[0]! + dx * cos + dy * sin, pivot[1]! - dx * sin + dy * cos];
  };

  const world = points.map(([x, y]) => toWorld(x, y));
  const axis = (Math.min(...world.map((p) => p[0])) + Math.max(...world.map((p) => p[0]))) / 2;
  const mirrored = world.map(([x, y]) => toLocal(2 * axis - x, y));
  const nextPoints = mirrored.map(([x, y]): [number, number] => [round4(x), round4(y)]);
  const nextBox = meshBoxOf(nextPoints);
  return {
    ...part,
    box: { x: round4(nextBox.x), y: round4(nextBox.y), w: round4(nextBox.w), h: round4(nextBox.h) },
    paint: { ...paint, points: nextPoints },
  };
}

/** 部件深拷贝：paint / binds / wts / pivot 都是 JSON 数据，直接整份克隆。 */
function clonePartOf(part: Part, id: string, name: string | undefined, mirror: boolean): Part {
  const copy = {
    ...part,
    id,
    ...(name === undefined ? {} : { name }),
    box: { ...part.box },
    ...(part.pivot === undefined ? {} : { pivot: [...part.pivot] as [number, number] }),
    ...(part.binds === undefined ? {} : { binds: [...part.binds] }),
    ...(part.wts === undefined ? {} : { wts: JSON.parse(JSON.stringify(part.wts)) as Part['wts'] }),
    paint: JSON.parse(JSON.stringify(part.paint)) as Part['paint'],
  } as Part;
  return mirror ? mirrorPartOf(copy, copy.box) : copy;
}

function duplicateOf(proto: FigProto, edit: Extract<OrderEdit, { k: 'duplicate' }>): OrderResult {
  const sources = targetPartsOf(proto, edit.parts);
  const base = normalizedLayersOf(proto);
  const picked = new Set(sources.map((part) => part.id));
  const takenIds = new Set(base.parts.map((part) => part.id));
  const usedNames = new Set(base.parts.map((part) => part.name).filter((name): name is string => name !== undefined));
  const created: string[] = [];
  const parts: Part[] = [];
  for (const part of base.parts) {
    parts.push(part);
    if (!picked.has(part.id)) continue;
    if (edit.mirror === true && (part.bone !== undefined || (part.binds?.length ?? 0) > 0 || (part.wts?.length ?? 0) > 0)) {
      throw new Error(`部件 "${part.id}" 已绑定骨，镜像复制暂不支持：先解绑再镜像`);
    }
    const id = freshPartId(takenIds);
    const baseName = part.name ?? part.id;
    const name = freshName(baseName, usedNames);
    parts.push(clonePartOf(part, id, name, edit.mirror === true));
    created.push(id);
  }
  return { proto: { ...proto, layers: base.layers, parts }, created };
}

export function orderEditOf(proto: FigProto, edit: OrderEdit): OrderResult {
  return edit.k === 'reorder' ? { proto: reorderOf(proto, edit), created: [] } : duplicateOf(proto, edit);
}
