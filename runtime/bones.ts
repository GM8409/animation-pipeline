// B7c · 骨链的可见几何：给画布叠骨用的中立出口
//
// 为什么不在 fig.ts 直接给 host 用：`Bone` / `Part` 是引擎私有类型（fig.ts 头注释与
// check-layers 都守着这条线）。host 要的只是"几段线 + 名字"，所以这里把 `Prototype`
// 收进、把四个数字递出去——边界不靠自觉，靠类型上根本拿不到骨结构。
import type { Prototype } from '../contract/schema/prototype.ts';
import { figEdit, figPartBinds, figSticks, figTree } from './interpreters/fig.ts';
import type { BoneEdit } from './interpreters/fig.ts';
import { areaAvailability } from './interpreters/fig-area.ts';
import type { AreaOp } from './interpreters/fig-area.ts';

export type { AreaOp };

/**
 * 对象态合并 / 布尔的按钮原因：与真正执行共用 `areaAvailability`，UI 不另写一套守卫。
 * `''` = 可用；其余是禁用原因（直接放按钮 title）。
 */
export function areaReasonOf(proto: Prototype, op: AreaOp, parts: readonly string[]): string {
  if (proto.engine !== 'fig') return '只支持几何实例';
  try {
    return areaAvailability(proto, op, parts).reason;
  } catch (error) {
    return error instanceof Error ? error.message : '当前选择不可用';
  }
}

/** 一段骨：关节 → 末端，坐标相对实例原点（世界量）。零长的骨两端相同，画布层画成圆点。 */
export interface Stick {
  readonly id: string;
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

const NONE: readonly Stick[] = [];

/**
 * 原型在某姿态下的骨链几何。
 *
 * code / host 引擎没有骨（脚本里想画什么自己决定），返回空数组而不是抛：
 * 骨架态对它们要的是"没有骨可画"，不是"这个工程坏了"。
 */
export function boneSticksOf(proto: Prototype, pose: Readonly<Record<string, number>>): readonly Stick[] {
  return proto.engine === 'fig' ? figSticks(proto, pose) : NONE;
}

/** 树上的一根：`depth` 是缩进层级（根为 0），`len` / `ang` 是原型的静息值，`name` 是骨名。 */
export interface BoneNode {
  readonly id: string;
  readonly parent: string | null;
  readonly depth: number;
  readonly len: number;
  readonly ang: number;
  readonly name: string | null;
  /** 范围归点半径（原型单位）；0 / 缺省 = 不参与范围归点。 */
  readonly wtR?: number;
}

const NO_TREE: readonly BoneNode[] = [];

/** 骨架树（侧栏用）。code / host 引擎没有骨，返回空数组。 */
export function boneTreeOf(proto: Prototype): readonly BoneNode[] {
  return proto.engine === 'fig' ? figTree(proto) : NO_TREE;
}

/** 一块部件的绑定：`bone` 空 = 没绑（按实例局部画，draw 的 `binds: null`）；多骨时 `binds` 列全关系。 */
export interface PartBind {
  readonly id: string;
  readonly bone: string | null;
  readonly binds?: readonly string[];
}

const NO_PARTS: readonly PartBind[] = [];

/**
 * 部件的绑定表（2026-12-12：绑定是**素材**的事实，`part.bone` 就是 draw 的 `shape.binds`）。
 * code / host 引擎没有骨可绑，返回空表而不是抛。
 */
export function partBindsOf(proto: Prototype): readonly PartBind[] {
  return proto.engine === 'fig' ? figPartBinds(proto) : NO_PARTS;
}

/**
 * 有部件绑着骨的素材名（骨架态"看得见谁"的判据，draw 的 `modePolicy.boundShape`：
 * `bind.bone` / `binds` / `wts` 有一个非空就算）。
 *
 * 2026-12-12：判据从"实例的 `binds` 非空"换成"它的素材有已绑部件"——绑定回到素材侧之后，
 * 实例自身不再有任何骨名。语义等价，因为一个实例用的就是它那份素材。
 */
export function boundKindsOf(prototypes: readonly Prototype[]): ReadonlySet<string> {
  const out = new Set<string>();
  for (const proto of prototypes) {
    if (partBindsOf(proto).some((part) => part.bone !== null)) out.add(proto.kind);
  }
  return out;
}

/**
 * 改结构（B7j）：改骨长 / 加子骨。`null` = 这个原型不是 fig（没有骨可改，不是出错）。
 *
 * 返回的仍是 `Prototype`：host 把它整份递回 `postDoc`，不解释里面的骨。
 */
export function editBoneOf(
  proto: Prototype,
  edit: BoneEdit,
): { readonly proto: Prototype; readonly bone: string; readonly select?: readonly string[] } | null {
  return proto.engine === 'fig' ? figEdit(proto, edit) : null;
}

export type { BoneEdit };

/**
 * 换父骨的可选项（B8d1）：`''` = 根，其余排除自己与自己的后代。
 *
 * 抄 draw 的 `#skParent`（`test_reparent_rejects_cycles_and_dock_select_works` 里
 * 断言下拉"含 '' 与 hip、不含 spine/neck/handR"）：下拉里出现自己或后代 = 让人一点就成环，
 * 所以候选在这里就剪掉，不靠事后报错。剪枝用"反复标记后代"而不是递归——树本来就浅。
 */
export function parentChoicesOf(
  nodes: readonly BoneNode[],
  bone: string,
): { readonly parent: string | null; readonly options: readonly string[] } {
  const banned = new Set<string>([bone]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const node of nodes) {
      if (node.parent !== null && banned.has(node.parent) && !banned.has(node.id)) {
        banned.add(node.id);
        grew = true;
      }
    }
  }
  const self = nodes.find((node) => node.id === bone);
  return {
    parent: self?.parent ?? null,
    options: ['', ...nodes.map((node) => node.id).filter((id) => !banned.has(id))],
  };
}
