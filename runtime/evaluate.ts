// B1b · 单动词求值：`appear` 与 `move`（arch-1.7 D7 / D11）
//
// 求值是**纯函数**：给定 (账本, t, edit)，没有别的东西可读。这一条是 `callHash` 的地基，
// 也是"编辑态不是第二套渲染器"能成立的原因（D11：只改一个开关）。
//
// 只算三种量：在不在（出生）、在哪（position 组）、多不透明（opacity 组）。
// 其余动词（`type` / `emphasize` / …）在 B2 进来，这一段把它们记进账本的 `pending`，
// 不静默假装"已经做了"——画面上少一个动作，账本上得看得见。
import type { Secs, World } from '../contract/types.ts';
import { world } from '../contract/types.ts';
import type { Behavior } from '../contract/schema/behavior.ts';
import type { AppearParams, EmphasizeParams, MoveParams, TypeParams } from '../contract/schema/verbs.ts';
import { IMPLEMENTED_VERBS, SEED_PAIRS } from '../contract/schema/verbs.ts';
import type { Slot } from '../contract/schema/project.ts';
import { DEFAULT_SLOTS } from '../contract/schema/project.ts';
import { resolveTo } from './slots.ts';
import type { Ledger } from './ledger.ts';
import round4 from './round.ts';
import { eased, lerp, progressOf } from './time.ts';

/** 一个实例在时刻 t 的样子。盒子与绘制在 render 里由它派生。 */
export interface InstanceState {
  readonly id: string;
  /** 由 ppear.params.proto 给：实例与原型的唯一绑定点（数据里没有实例表）。 */
  readonly proto: string;
  readonly at: World;
  /** 出生尺寸（局部）。fig 会用自己的几何把它盖掉，程序化原型拿它当给定的盒子。 */
  readonly size: { readonly w: number; readonly h: number };
  /** 内容（content 组）。空对象 = 用原型自己的文案；`{text:''}` = 明确画空。 */
  readonly content: Readonly<{ readonly text?: string }>;
  readonly alpha: number;
  readonly focus: number;
  /** 视差层（R5）：0 = 不跟镜头动，1 = 完全跟随。不写就是 1。 */
  readonly depth: number;
}

interface Acc {
  proto: string;
  at: World;
  size: { w: number; h: number };
  content: { text?: string };
  alpha: number;
  focus: number;
  depth: number;
  exists: boolean;
}

const paramsOf = (behavior: Behavior): unknown => behavior.params;

function appearOf(behavior: Behavior): AppearParams {
  return IMPLEMENTED_VERBS.appear.parse(paramsOf(behavior));
}

function moveOf(behavior: Behavior): MoveParams {
  return IMPLEMENTED_VERBS.move.parse(paramsOf(behavior));
}

function typeOf(behavior: Behavior): TypeParams {
  return IMPLEMENTED_VERBS.type.parse(paramsOf(behavior));
}

function emphasizeOf(behavior: Behavior): EmphasizeParams {
  return IMPLEMENTED_VERBS.emphasize.parse(paramsOf(behavior));
}

/**
 * `appear`：出生 + 初值（B8 推论 4：静态构图也是一条行为）。
 *
 * `edit: true` 时视为已完成（D11）：`at` 之前也按"入场结束"的样子存在，
 * 否则 t=0 时那半秒后才出现的卡片选不中。只改这一件事，别的动作照常按 t 求值。
 */
function applyAppear(state: Acc, behavior: Behavior, t: Secs, edit: boolean): void {
  const params = appearOf(behavior);
  state.proto = params.proto;
  // 视差层：与"在不在场"无关，出生那一刻就定了（R5 / arch-3 F2 第 4 条）。
  state.depth = params.depth ?? 1;

  // 初值写字只走这张表（`contract/schema/verbs.ts` 的 SEED_PAIRS）：
  // 校验那边判"要么都给"，这里判"两个都有才写"，同一份事实一处定义。
  for (const pair of SEED_PAIRS) {
    const a = params[pair.a];
    const b = params[pair.b];
    if (a === undefined || b === undefined) continue;
    if (pair.group === 'at') state.at = world(a, b);
    else state.size = { w: a, h: b };
  }

  const [from, to] = params.opacity ?? [1, 1];

  if (edit) {
    state.exists = true;
    state.alpha = to;
    return;
  }
  if (t < behavior.at) return;

  state.exists = true;
  const p = progressOf(behavior.at, behavior.dur, t);
  state.alpha = lerp(from, to, p);
}

/** `move`：从当前落点线性/缓动到 `to`（世界坐标或命名落点）。 */
function applyMove(
  state: Acc,
  behavior: Behavior,
  t: Secs,
  slots: readonly Slot[],
  clipId: string,
): void {
  if (!state.exists) return;
  const params = moveOf(behavior);
  if (t < behavior.at) return;

  const target = resolveTo(params, slots, { clip: clipId, bid: behavior.bid });
  const p = eased(params.ease, progressOf(behavior.at, behavior.dur, t));
  state.at = world(lerp(state.at.x, target.x, p), lerp(state.at.y, target.y, p));
}

/**
 * `type`：逐字揭示（content 组）。
 *
 * 按**码点**切，不按 UTF-16 码元：`[...text]` 把 emoji 与增补平面字符各算一个，
 * 否则一个 emoji 会先露出半个代理对。进度只用 `dur`（速度是派生量，见 `TypeParamsSchema`）。
 *
 * `edit: true` 视为已完成（D11 同一条）：编辑时不该看到半句话。
 */
function applyType(state: Acc, behavior: Behavior, t: Secs, edit: boolean): void {
  const params = typeOf(behavior);
  const chars = [...params.text];

  if (edit) {
    state.content = { text: params.text };
    return;
  }
  if (t < behavior.at) return;

  const p = progressOf(behavior.at, behavior.dur, t);
  const shown = chars.slice(0, Math.ceil(p * chars.length)).join('');
  state.content = { text: shown };
}

/**
 * `emphasize`：把 `focus` 从当前值插到 `level`（attention 组）。
 *
 * 起点是"这一刻的 `focus`"，所以连续的强调能累进；不存在两个起点（见 `EmphasizeParamsSchema`）。
 * **画面上暂时看不出差别**：`focus` 的视觉由 B6 定，B2 只保证它进了账本与 `callHash`。
 */
function applyEmphasize(state: Acc, behavior: Behavior, t: Secs, edit: boolean): void {
  const params = emphasizeOf(behavior);
  const level = params.level ?? 1;

  if (edit) {
    state.focus = level;
    return;
  }
  if (t < behavior.at) return;

  const p = progressOf(behavior.at, behavior.dur, t);
  state.focus = lerp(state.focus, level, p);
}

/**
 * 求这一帧的实例状态。
 *
 * 返回按 `id` 排序：绘制顺序与 z 次序是两件事（B8 的 depth 还没进来），
 * 但求值结果本身必须稳定——同一 t 两次调用必须逐字段相等，否则基线网永远红。
 */
export function evaluateAt(
  ledger: Ledger,
  t: Secs,
  opts: { readonly edit?: boolean; readonly slots?: readonly Slot[] } = {},
): InstanceState[] {
  const edit = opts.edit ?? false;
  const slots = opts.slots ?? DEFAULT_SLOTS;
  const states: InstanceState[] = [];

  for (const lane of ledger.lanes) {
    // carry 过来的实例：这一段可能一条行为都没有，但它已经在场上了。
    // B1 里它停在原点、alpha 1：接续上一段的末态要 B8 的 carry 表，这里不假装知道。
    const state: Acc = {
      proto: '',
      at: world(0, 0),
      size: { w: 0, h: 0 },
      content: {},
      alpha: 1,
      focus: 1,
      depth: 1,
      exists: ledger.carried.includes(lane.id),
    };

    for (const behavior of lane.behaviors) {
      switch (behavior.action) {
        case 'appear':
          applyAppear(state, behavior, t, edit);
          break;
        case 'move':
          applyMove(state, behavior, t, slots, ledger.clip);
          break;
        case 'type':
          applyType(state, behavior, t, edit);
          break;
        case 'emphasize':
          applyEmphasize(state, behavior, t, edit);
          break;
        default:
          // 未实现的动词：账本的 `pending` 里已经列出来了，这里不装作做过。
          break;
      }
    }

    if (!state.exists) continue;
    if (state.proto === '') {
      throw new Error(
        `实例 "${lane.id}" 在场却没有原型：carry 进来的实例要靠上一段的 appear 定 proto（B8），` +
          '本段自己生出来的实例必须在 appear.params.proto 里点名',
      );
    }
    // 出口处一律过 round4：`0.7 − 0.5` 是 0.19999999999999996，这个尾巴会进 `callHash`。
    states.push({
      id: lane.id,
      proto: state.proto,
      at: world(round4(state.at.x), round4(state.at.y)),
      size: { w: round4(state.size.w), h: round4(state.size.h) },
      content: state.content,
      alpha: round4(state.alpha),
      focus: round4(state.focus),
      depth: state.depth,
    });
  }

  return states.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
