// B1b · 单动词求值：`appear` 与 `move`（arch-1.7 D7 / D11）
//
// 求值是**纯函数**：给定 (账本, t, edit)，没有别的东西可读。这一条是 `callHash` 的地基，
// 也是"编辑态不是第二套渲染器"能成立的原因（D11：只改一个开关）。
//
// 只算三种量：在不在（出生）、在哪（position 组）、多不透明（opacity 组）。
// 其余动词（`type` / `emphasize` / …）在 B2 进来，这一段把它们记进账本的 `pending`，
// 不静默假装"已经做了"——画面上少一个动作，账本上得看得见。
import type { Secs, World, Relation } from '../contract/types.ts';
import { world } from '../contract/types.ts';
import type { Behavior } from '../contract/schema/behavior.ts';
import type {
  AppearParams,
  DeriveParams,
  EmphasizeParams,
  MorphParams,
  MoveParams,
  PointParams,
  TypeParams,
} from '../contract/schema/verbs.ts';
import { IMPLEMENTED_VERBS, PoseParamsSchema, SEED_PAIRS } from '../contract/schema/verbs.ts';
import type { Mark } from '../contract/schema/project.ts';
import { DEFAULT_MARKS } from '../contract/schema/project.ts';
import { existenceOf, fadeDurOf } from '../contract/life.ts';
import type { Existence } from '../contract/life.ts';
import { resolveTo } from './marks.ts';
import { boxedOf, initialOf } from './boxed.ts';
import type { Acc } from './boxed.ts';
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
  /** 整体等比缩放（appear.params.scale，缺省 1）；缺省时不写这个键，旧数据快照保持不变。 */
  readonly scale?: number;
  /** 整体旋转（appear.params.rot，缺省 0）；缺省时不写这个键，旧数据快照保持不变。 */
  readonly rot?: number;
  /** 内容（content 组）。空对象 = 用原型自己的文案；`{text:''}` = 明确画空。 */
  readonly content: Readonly<{ readonly text?: string }>;
  readonly alpha: number;
  readonly focus: number;
  /** 视差层（R5）：0 = 不跟镜头动，1 = 完全跟随。不写就是 1。 */
  readonly depth: number;
  /** 结构量（structure 组）：`骨id → 增量度`。`derive` 写它；`pose:<骨>` 也归这里（B5 未接）。 */
  readonly structure: Readonly<Record<string, number>>;
  /**
   * 指向（relation 组）。只有 `point` 写，且**没有渲染面**（arch-1.6：归 B8）。
   */
  readonly relation: Relation | null;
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

function morphOf(behavior: Behavior): MorphParams {
  return IMPLEMENTED_VERBS.morph.parse(paramsOf(behavior));
}

function deriveOf(behavior: Behavior): DeriveParams {
  return IMPLEMENTED_VERBS.derive.parse(paramsOf(behavior));
}

function pointOf(behavior: Behavior): PointParams {
  return IMPLEMENTED_VERBS.point.parse(paramsOf(behavior));
}

/**
 * 存在块：铺基础属性（proto / 位置 / 尺寸 / 缩放 / 旋转 / 视差层）。
 *
 * 它不再是"只在 at 之后才生效的一次淡入"：在不在场、淡入淡出由 `evaluateAt` 按
 * `existenceOf(anchor)` 的存在区间统一决定；这里只写基础初值。
 */
function applyAppearance(state: Acc, behavior: Behavior): void {
  const params = appearOf(behavior);
  state.proto = params.proto;
  state.scale = params.scale ?? 1;
  state.rot = params.rot ?? 0;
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
  state.exists = true;
  state.alpha = 1;
}

/** 渐入：默认 0 → 1；显式给 `opacity` 时按那一对插值。 */
function enterAlphaOf(life: Existence, t: Secs, edit: boolean): number {
  const enter = life.enter;
  const to = enter?.opacity?.[1] ?? 1;
  if (edit || enter === null) return to;
  const dur = fadeDurOf(enter, life.duration);
  if (dur <= 0) return to;
  const from = enter.opacity?.[0] ?? 0;
  const p = progressOf(life.start, dur, t);
  return lerp(from, to, p);
}

/** 渐出：贴存在右端；不写 opacity 就从此刻的透明度淡到 0（不要固定从 1 开始）。 */
function applyExit(state: Acc, life: Existence, t: Secs): void {
  const exit = life.exit;
  if (exit === null) return;
  const dur = fadeDurOf(exit, life.duration);
  if (dur <= 0) return;
  const start = life.end - dur;
  if (t < start - 1e-9) return;
  const p = progressOf(start, dur, t);
  const from = exit.opacity?.[0] ?? state.alpha;
  const to = exit.opacity?.[1] ?? 0;
  state.alpha = lerp(from, to, p);
  if (p >= 1 - 1e-9 && to <= 0) state.exists = false;
}

/** `move`：从当前落点线性/缓动到 `to`（世界坐标或命名落点）。 */
function applyMove(
  state: Acc,
  behavior: Behavior,
  t: Secs,
  marks: readonly Mark[],
  clipId: string,
): void {
  if (!state.exists) return;
  const params = moveOf(behavior);
  if (t < behavior.at) return;

  const target = resolveTo(params, marks, { clip: clipId, bid: behavior.bid });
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
 * `morph`：尺寸从当前值插到 `to`（shape 组）。
 *
 * 只给 `w` 就只动宽，另一维保持——不给的分量不是 0，是"不要求改"。
 * 对 fig 原型画面不变（`measureFig` 只吃原型几何）；可见效果在程序化原型上（`measure(box)`）。
 */
function applyMorph(state: Acc, behavior: Behavior, t: Secs, edit: boolean): void {
  const params = morphOf(behavior);
  const { w, h } = params.to;

  if (edit) {
    state.size = { w: w ?? state.size.w, h: h ?? state.size.h };
    return;
  }
  if (t < behavior.at) return;

  const p = eased(params.ease, progressOf(behavior.at, behavior.dur, t));
  state.size = {
    w: w === undefined ? state.size.w : lerp(state.size.w, w, p),
    h: h === undefined ? state.size.h : lerp(state.size.h, h, p),
  };
}

/**
 * `derive`：把 `from` 骨的**当前**角度派给 `to` 骨（structure 组）。
 *
 * "当前"= 走到这条行为时 `structure` 里的值；没设过就是 0（静息）。
 * 这是快照赋值，不是持续跟随：`from` 之后再转，`to` 不会跟着动——要跟随就得再写一条 derive。
 * 骨名是否存在由 `buildStage` 查（这里只认数据）。
 */
function applyDerive(state: Acc, behavior: Behavior, t: Secs, edit: boolean): void {
  const params = deriveOf(behavior);
  const source = state.structure[params.from] ?? 0;
  const current = state.structure[params.to] ?? 0;

  // 与 `pose` 同一条时序（B7e）：到点了就"完成"，没到点一律不算——
  // 否则在 1.0 之前调姿态，会被远期的 derive 抢走结果。
  if (t < behavior.at) return;
  if (edit) {
    state.structure = { ...state.structure, [params.to]: source };
    return;
  }

  const p = progressOf(behavior.at, behavior.dur, t);
  state.structure = { ...state.structure, [params.to]: lerp(current, source, p) };
}

/**
 * `point`：记下指向（relation 组）。**没有渐变**——指向要么有、要么没有，
 * 中间没有"指向 60%"这种状态，所以 `dur` 只决定"从哪天起指"，不参与插值。
 */
function applyPoint(state: Acc, behavior: Behavior, t: Secs, edit: boolean): void {
  if (edit) {
    state.relation = pointOf(behavior);
    return;
  }
  if (t < behavior.at) return;
  state.relation = pointOf(behavior);
}

/**
 * `pose:<骨>`：fig 派生出来的能力（H2.2），写 `structure[骨]` 的**增量度**。
 *
 * 为什么必须在 B5a 里接上：`derive` 的来源是 `structure` 里的当前值，而唯一能写出非零
 * 角度的动作就是 `pose:<骨>`。少了它，`derive` 只能派生 0——一个永远空转的动词。
 * 值是叠加在骨静息角上的增量（`fig.ts` 的 `ang = base + bone.angle + pose[id]`），不是绝对角。
 */
function applyPose(state: Acc, bone: string, behavior: Behavior, t: Secs, edit: boolean): void {
  const params = PoseParamsSchema.parse(paramsOf(behavior));
  const current = state.structure[bone] ?? 0;

  // 编辑态的"完成"指**已经到点的块**，不是"全段最后一块"（B7e 撞出来的）：
  // 在 2.0 加一块姿态，若它连 1.0 也生效，人在 1.0 拖骨就永远被远期的块盖住，
  // 预览与落盘结果对不上。appear 相反——它提前生效是为了看见完整构图（D11）。
  if (t < behavior.at) return;
  if (edit) {
    state.structure = { ...state.structure, [bone]: params.deg };
    return;
  }

  const p = progressOf(behavior.at, behavior.dur, t);
  state.structure = { ...state.structure, [bone]: lerp(current, params.deg, p) };
}

/**
 * 求这一帧的实例状态。
 *
 * 返回按 `id` 排序：绘制顺序与 z 次序是两件事（B8 的深度还没进来），
 * 但求值结果本身必须稳定——同一 t 两次调用必须逐字段相等，否则基线网永远红。
 */
export function evaluateAt(
  ledger: Ledger,
  t: Secs,
  opts: { readonly edit?: boolean; readonly marks?: readonly Mark[]; readonly seed?: ReadonlyMap<string, InstanceState> } = {},
): InstanceState[] {
  const edit = opts.edit ?? false;
  const marks = opts.marks ?? DEFAULT_MARKS;
  const seed = opts.seed;
  const states: InstanceState[] = [];

  for (const lane of ledger.lanes) {
    // carry 过来的实例：初值是上一段收尾那一刻的样子（`runtime/carry.ts` 递进来）。
    // 没有初值又在本段 entry 里点名了 → 是数据接错段，出口处点名报（不在这假装它在原点）。
    const carried = ledger.carried.includes(lane.id);
    const state = initialOf(seed?.get(lane.id));
    const anchor = lane.behaviors.find((behavior) => behavior.action === 'appear');
    const life = anchor === undefined ? null : existenceOf(anchor);

    // 存在区间是第一等语义：只有 `[start, end]` 内才在场，动作块不能改变寿命。
    // 跨段 carry 且本段没写存在块的实例没有自己的区间：整段都在（等下一段按 entry 接）。
    // edit:true 不按区间拦（D11：编辑态要能看见并选中所有实例）。
    if (!edit && life !== null && (t < life.start - 1e-9 || t > life.end + 1e-9)) continue;

    if (life !== null) {
      applyAppearance(state, life.anchor);
      state.alpha = enterAlphaOf(life, t, edit);
    }

    for (const behavior of lane.behaviors) {
      // 存在块只在上面铺初值；寿命与渐入/渐出不走动作插值。
      if (behavior.action === 'appear' || behavior.action === 'vanish') continue;
      // 素材派生能力（`pose:<骨>`）没有固定名单，只能按前缀分派；判不了的名字走 pending。
      if (behavior.action.startsWith('pose:')) {
        applyPose(state, behavior.action.slice('pose:'.length), behavior, t, edit);
        continue;
      }
      switch (behavior.action) {
        case 'move':
          applyMove(state, behavior, t, marks, ledger.clip);
          break;
        case 'type':
          applyType(state, behavior, t, edit);
          break;
        case 'emphasize':
          applyEmphasize(state, behavior, t, edit);
          break;
        case 'morph':
          applyMorph(state, behavior, t, edit);
          break;
        case 'derive':
          applyDerive(state, behavior, t, edit);
          break;
        case 'point':
          applyPoint(state, behavior, t, edit);
          break;
        default:
          // 未实现的动词：账本的 `pending` 里已经列出来了，这里不装作做过。
          break;
      }
    }

    // 渐出贴存在右端；走完到 0 就是这一帧不在场（正常熄灭，不是 carry 断线）。
    if (life !== null && !edit) applyExit(state, life, t);
    if (!edit && state.exists === false && life !== null) continue;

    // 要画就给状态、要跳过就给 null；"entry 点名却接不上""在场却没原型"都在里面点名报。
    const out = boxedOf(lane.id, state, carried);
    if (out !== null) states.push(out);
  }

  return states.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
