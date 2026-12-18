// 实例状态的"起点"与"出口"。
//
// 从 `evaluate.ts` 拆出来的原因很实在：它两个都做（读初值、给出口）之后顶破了 400 行硬线，
// 而这两件事本来就和"逐条行为怎么叠"没共同状态——它们只碰累加器的形状。
// 逐条行为的 `applyXxx` 留在 `evaluate.ts`，这里只管首尾，所以没有循环依赖的诱惑。
import type { Relation, World } from '../contract/types.ts';
import { world } from '../contract/types.ts';
import round4 from './round.ts';
import type { InstanceState } from './evaluate.ts';

/** 求值期的可变累加器。出口时才过 `round4`、才变成 `InstanceState`。 */
export interface Acc {
  proto: string;
  at: World;
  size: { w: number; h: number };
  scale: number;
  rot: number;
  content: { text?: string };
  alpha: number;
  focus: number;
  depth: number;
  structure: Record<string, number>;
  relation: Relation | null;
  exists: boolean;
}

/**
 * 段首的累加器初值：有 carry 就照上一段末态起（`runtime/carry.ts` 递进来），没有就从零起。
 * 从零起的那份 `exists:false`——不是"在原点、透明"，是"这一帧还没有它"。
 */
export function initialOf(from: InstanceState | undefined): Acc {
  if (from === undefined) {
    return {
      proto: '',
      at: world(0, 0),
      size: { w: 0, h: 0 },
      scale: 1,
      rot: 0,
      content: {},
      alpha: 1,
      focus: 1,
      depth: 1,
      structure: {},
      relation: null,
      exists: false,
    };
  }
  return {
    proto: from.proto,
    at: from.at,
    size: { w: from.size.w, h: from.size.h },
    scale: from.scale ?? 1,
    rot: from.rot ?? 0,
    content: { ...from.content },
    alpha: from.alpha,
    focus: from.focus,
    depth: from.depth,
    structure: { ...from.structure },
    relation: from.relation,
    exists: true,
  };
}

/** `structure` 统一过 `round4`：`lerp` 的浮点尾巴会进 `callHash`（与出口处的纪律同一条）。 */
function roundedStructure(structure: Readonly<Record<string, number>>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [bone, deg] of Object.entries(structure)) out[bone] = round4(deg);
  return out;
}

/**
 * 一条轨道收尾：要画就返回这一帧的状态，要跳过就 null。
 *
 * 两种"缺东西"都点名报，因为都是数据接错、不是"这一刻还没到"：
 * entry 点名了却接不上（上一段把它收掉了 / 名字写错）、在场却没有原型（本段没 appear）。
 */
export function boxedOf(id: string, state: Acc, carried: boolean): InstanceState | null {
  if (!state.exists) {
    if (carried) {
      throw new Error(
        `实例 "${id}" 在这一段的 entry 里，但上一段收尾时并不在场：` +
          '要么上一段把它收掉了，要么名字写错了（carry 只接上一段的末态）',
      );
    }
    return null;
  }
  if (state.proto === '') {
    throw new Error(
      `实例 "${id}" 在场却没有原型：本段自己生出来的实例必须在 appear.params.proto 里点名，` +
        '接过来的实例要靠上一段的 appear 定 proto（carry）',
    );
  }
  // 出口处一律过 round4：`0.7 − 0.5` 是 0.19999999999999996，这个尾巴会进 `callHash`。
  return {
    id,
    proto: state.proto,
    at: world(round4(state.at.x), round4(state.at.y)),
    size: { w: round4(state.size.w), h: round4(state.size.h) },
    ...(state.scale === 1 ? {} : { scale: round4(state.scale) }),
    ...(state.rot === 0 ? {} : { rot: round4(state.rot) }),
    content: state.content,
    alpha: round4(state.alpha),
    focus: round4(state.focus),
    depth: state.depth,
    structure: roundedStructure(state.structure),
    relation: state.relation,
  };
}