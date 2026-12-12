// B6a · 会话三态与选中（纯函数：不读 store、不碰 DOM、不改工程数据）
//
// 三条来自 draw 的实测（docs/refs/draw-interact.md §2、§4）：
//   1. 选中是语义：`{ shapes, bones }` 两个集合，指针只负责产生"要点谁"（R10）；
//   2. 三态是能力矩阵 + 作用域：对象=全部、编辑=全部（靠 D11 按完成态画）、骨架=已绑骨的实例；
//   3. 作用域只影响**画什么**，不影响 `frame`——否则基线 hash 会随"当时选中谁"漂。
//
// 这里没有"骨选中"的实现：我们的骨来自素材（fig 的 `bones`），不是工程数据，
// 点选骨要先把 bone 映射进契约（B6d）。`bones` 字段先留着，让 API 形状不再变一次。
import type { Box, InstanceView } from '../../contract/types.ts';

export type Mode = 'object' | 'edit' | 'skeleton';

/**
 * 一根被选中的骨。**必须带实例**：骨名只在一份素材内部唯一，两只实例都有 `root` 时
 * 光存字符串会让两边一起亮（B7d 之前的实际行为），`pose:root` 也就分不清改的是谁。
 */
export interface BoneRef {
  readonly instance: string;
  readonly bone: string;
}

export interface Selection {
  readonly shapes: readonly string[];
  readonly bones: readonly BoneRef[];
}

export const EMPTY: Selection = { shapes: [], bones: [] };

/**
 * 当前模式下"能看见的实例"。返回 `null` 表示不限制（省掉调用方一次 Set 构造）。
 *
 * - 对象：全部；
 * - 编辑：**也是全部**。隔离靠"只有选中的能改"，不靠"把别的藏起来"——摆位要看得到
 *   周围的构图（文案在哪、邻居在哪）。D11 的 `edit:true` 已经保证它们都是完成态，
 *   不需要再用作用域挡中间帧。第一版收窄成"只亮选中"，摆一张卡片时看不见旁边的文字，
 *   那是把 draw 的 `active` 作用域读成了"隐藏其余"；
 * - 骨架：只显示**素材里有部件绑骨**的实例。
 *
 * 骨架这一条 2026-12-12 两次更正，第二次才是对的：
 * 第一版判据是 `hasBones(material)`（"这份素材有骨"）——那是**素材**的属性，结果是每只
 * arm 实例都被显示，包括一根部件都没绑的那些。后来改成看实例的 `binds` 非空——但 `binds`
 * 本身就是错的落点（绑定是素材事实，见 `Part.bone`），实例上根本没有这个字段了。
 * 现在按 draw 的 `boundShape`：骨架态显示"绑了骨的东西"，而绑定写在素材里，所以判据是
 * **它用的素材有已绑部件**（`boundKindsOf(prototypes)`），实例只按 `proto` 对上。
 * 骨架态仍然不许改选中集（`pointer.ts` 的 `grabInstance`），绑定入口在骨架面板。
 */
export function visibleIn(
  mode: Mode,
  selection: Selection,
  views: readonly InstanceView[],
  bound: ReadonlySet<string>,
): ReadonlySet<string> | null {
  if (mode !== 'skeleton') return null;
  const out = new Set<string>();
  for (const view of views) {
    if (bound.has(view.proto)) out.add(view.id);
  }
  return out;
}

/**
 * 组展开（draw 的 `objsel.js:105 expandGroupRefs`）：对象态下，点中组里任一成员 = 选中整组；
 * **编辑态与骨架态不展开**——draw 的原话是"编辑态仍按单个实例进入"，进了单实例编辑还连带
 * 选中整组，改的就不是你点的那一个了。
 *
 * `groups` 是摊平表（成员 id → 整组成员），来自 `Scene.groups`；没有组就原样返回（不 new Set）。
 */
export function expandGroups(
  mode: Mode,
  ids: readonly string[],
  groups: ReadonlyMap<string, readonly string[]>,
): readonly string[] {
  if (mode !== 'object' || groups.size === 0) return ids;
  const out: string[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    const members = groups.get(id) ?? [id];
    for (const member of members) {
      if (seen.has(member)) continue;
      seen.add(member);
      out.push(member);
    }
  }
  return out;
}

/**
 * 选骨（含 Shift 多选，B8c1 / F7 的批量换父要用它）。
 *
 * draw 的 `boneIds()` 是一组骨 id（多骨选择是常态，`pointbind_core.py::multi_bone_selection_blocks_brush`）。
 * 我们多了一个约束：骨名只在**一份素材**内部唯一，所以集合里只收同一个实例的骨——
 * Shift 点到另一只实例的骨时按"换一只"处理（整组替换），不混在一起。
 */
export function boneSelection(
  prev: readonly BoneRef[],
  instance: string,
  bone: string | null,
  additive: boolean,
): readonly BoneRef[] {
  if (bone === null) return [];
  const same = prev.length > 0 && prev[0]!.instance === instance;
  if (!additive || !same) return [{ instance, bone }];
  const exists = prev.some((ref) => ref.bone === bone);
  return exists ? prev.filter((ref) => ref.bone !== bone) : [...prev, { instance, bone }];
}

/** 对象态点选：命中一个成员就按整组算（draw 的 `expandGroupRefs` 在 `replaceSelection` 里做同一件事）。 */
export function selectGrouped(
  id: string | null,
  prev: Selection,
  additive: boolean,
  mode: Mode,
  groups: ReadonlyMap<string, readonly string[]>,
): Selection {
  if (id === null) return additive ? prev : EMPTY;
  const hit = expandGroups(mode, [id], groups);
  if (!additive) return { shapes: [...hit], bones: [] };
  // 整组都在集合里 → 这一次是"取消整组"；否则补进缺的那些。
  const allIn = hit.every((item) => prev.shapes.includes(item));
  const shapes = allIn
    ? prev.shapes.filter((item) => !hit.includes(item))
    : [...prev.shapes, ...hit.filter((item) => !prev.shapes.includes(item))];
  return { shapes, bones: prev.bones };
}

/**
 * 点选。`id` 为 null = 点空白 → 清空。
 * `additive`（Shift）：已在集合里就移除，不在就加入——与 draw 的 Shift 多选同义。
 * 不加选时只留一个：draw 的"选中是语义"要求单选永远是长度 1 或 0。
 *
 * 组展开在**调用方**做（`expandGroups` / `selectGrouped`）：`select` 只管集合运算，不知道什么是组。
 */
export function select(id: string | null, prev: Selection, additive = false): Selection {
  if (id === null) return additive ? prev : EMPTY;
  if (!additive) return { shapes: [id], bones: [] };
  const hit = prev.shapes.includes(id);
  return {
    shapes: hit ? prev.shapes.filter((item) => item !== id) : [...prev.shapes, id],
    bones: prev.bones,
  };
}

/**
 * 框选：盒相交就选中（draw 的 `box` 拖拽）。
 * 用半开区间（`>` / `<`）而不是闭区间：共享一条边不算"框住"，否则拖到边线会一次选中两排。
 */
export function boxSelect(rect: Box, boxes: readonly { readonly id: string; readonly box: Box }[]): string[] {
  const left = Math.min(rect.x, rect.x + rect.w);
  const right = Math.max(rect.x, rect.x + rect.w);
  const top = Math.min(rect.y, rect.y + rect.h);
  const bottom = Math.max(rect.y, rect.y + rect.h);
  const out: string[] = [];
  for (const item of boxes) {
    const { box } = item;
    if (box.x < right && box.x + box.w > left && box.y < bottom && box.y + box.h > top) out.push(item.id);
  }
  return out;
}

/**
 * 快捷键 → 模式（`interact/keys.js` 的同义表，只收我们真做了的四条）。
 * Tab 在对象/编辑之间跳；Esc 逐级退（骨架 → 编辑 → 对象）；`1/2/3` 是编辑子面，B6a 还没子面，先归编辑。
 */
export function nextMode(mode: Mode, key: 'tab' | 'escape' | '1' | '2' | '3'): Mode {
  if (key === 'tab') return mode === 'object' ? 'edit' : 'object';
  if (key === 'escape') {
    if (mode === 'skeleton') return 'edit';
    if (mode === 'edit') return 'object';
    return 'object';
  }
  return 'edit';
}
