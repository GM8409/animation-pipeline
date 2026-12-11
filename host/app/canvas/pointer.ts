// B7g · 画布的指针三段（down / move / up）：从 `CanvasArea` 搬出来，行为一字不改
//
// 搬的原因只有一条：`CanvasArea.tsx` 顶到 399 行（硬线 400），而它还要继续长。
// 指针逻辑的依赖全部是 ref + store + 两三个命令函数，搬出去之后组件只剩
// "建孤岛、绑事件、按 t 重画"——没有一处需要读 props 的新状态。
//
// 三段各自是模块级函数（`createPointer` 只做组装）：一个 175 行的工厂会被
// check-size 判成"同时在管三件事"，事实也如此。
//
// 一个约定保持不动：`drag` / `band` / `pose` 三者互斥，且**先判 pan**
// （中键平移最优先，任何模态下都不该改选中）。
import type { Box } from '../../../contract/types.ts';
import type { Stage } from '../../../runtime/render.ts';
import { clipAt, frameAt, screenBoxOf } from '../../../runtime/render.ts';
import { dispatchSession } from '../commands.ts';
import { sceneStore, timelineStore } from '../state.ts';
import { boxSelect, expandGroups } from '../session.ts';
import type { BoneRef } from '../session.ts';
import type { Island, RenderOpts } from './island.ts';
import { toCanvasPoint } from './interact.ts';
import type { Pt } from './interact.ts';
import { DRAG_MIN_PX, dragPx, dragStart, dragTo, isDrag, worldDeltaOf } from './drag.ts';
import type { DragState } from './drag.ts';
import { focusOf, hitBone, jointOf, tipOf } from './bones.ts';
import { boneTreeOf } from '../../../runtime/bones.ts';

/** 末端命中容差（画布像素）：比骨线的 6px 宽一点——末端是个圆点，目标是抓住它。 */
const END_HIT = 10;
import type { Viewport } from './view.ts';
import { panBy } from './view.ts';
import type { PoseSet } from '../patch.ts';

/** 一个可写的槽。用结构类型而不是 React 的 `MutableRefObject`：这一层不认 React。 */
export interface Slot<T> {
  current: T;
}

const normRect = (a: Pt, b: Pt): Box => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  w: Math.abs(b.x - a.x),
  h: Math.abs(b.y - a.y),
});

/** 关节 → 指针的角度（度）。取景只有等比缩放与平移，屏幕角度可以直接当世界角度用。 */
const angleOf = (a: { readonly x: number; readonly y: number }, b: Pt): number =>
  (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;

/** 一次拖骨：按下时的角度与姿态增量，松手时用"起点 + 角度差"算最终 deg。 */
export interface PoseDrag {
  readonly ref: BoneRef;
  readonly joint: { readonly x: number; readonly y: number };
  readonly ang0: number;
  readonly deg0: number;
  deg: number;
}

/**
 * 一次拖末端（B8d3）：同时改长度与朝向，松手才落盘。
 *
 * `len0`/`deg0` 是按下那一刻的样子（用来判"有没有真拖"），`scale` 是"每原型单位多少像素"
 * ——从关节到末端的屏幕距离除原长得到，缩放与 `unit` 都含在里面，不用另算。
 */
export interface EndDrag {
  readonly ref: BoneRef;
  readonly kind: string;
  readonly joint: { readonly x: number; readonly y: number };
  readonly len0: number;
  readonly deg0: number;
  readonly scale: number;
  readonly pose: Readonly<Record<string, number>>;
  len: number;
  deg: number;
}

export interface PointerDeps {
  readonly island: () => Island | null;
  readonly stage: Stage;
  readonly chrome: () => RenderOpts;
  readonly view: Slot<Viewport>;
  readonly pan: Slot<Pt | null>;
  readonly drag: Slot<DragState | null>;
  readonly bandStart: Slot<Pt | null>;
  readonly band: Slot<Box | null>;
  readonly pose: Slot<PoseDrag | null>;
  /** 正在拖末端（B8d3）：与 `pose` 互斥——一个改结构、一个改姿态。 */
  readonly end: Slot<EndDrag | null>;
  /** 绑定拾取期间指针停在谁身上（B8c2，draw 的 `bindHot`）：只为了描一圈暖色。 */
  readonly bindHover: Slot<string | null>;
  /** 把这一组实例绑到这些骨上（B8c2）：写盘在 hook 里，指针只负责"点到了谁"。 */
  readonly bindTo: (clipId: string, ids: readonly string[], bones: readonly string[]) => Promise<unknown>;
  readonly aim: Slot<
    { readonly joint: { readonly x: number; readonly y: number }; readonly pointer: Pt; readonly deg: number } | null
  >;
  readonly commitMove: (clipId: string, ids: readonly string[], delta: { readonly dx: number; readonly dy: number }) => Promise<unknown>;
  readonly commitPose: (clipId: string, set: PoseSet) => Promise<unknown>;
  /** 改结构（B8d3）：`{k:'end'}` 交给 `useBoneEdit`，写的是 proto.json。 */
  readonly commitEnd: (kind: string, bone: string, worldAng: number, len: number, pose: Readonly<Record<string, number>>) => Promise<unknown>;
}

export interface PointerHandlers {
  readonly down: (event: PointerEvent) => void;
  readonly move: (event: PointerEvent) => void;
  readonly up: (event: PointerEvent) => void;
}

/** 组表为空时的常量：`expandGroups` 见到空表原样返回，省掉每次点选一个 Map（与 commands 同一条）。 */
const NO_GROUPS: ReadonlyMap<string, readonly string[]> = new Map();

/** 抓一个指针（合成事件没有真实 pointerId，捕获会抛：抓不到也照样收 move/up）。 */
const capture = (island: Island, event: PointerEvent): void => {
  try {
    island.canvas.setPointerCapture(event.pointerId);
  } catch {
    /* 没有可捕获的指针 */
  }
};

const release = (island: Island, event: PointerEvent): void => {
  try {
    island.canvas.releasePointerCapture(event.pointerId);
  } catch {
    /* 没捕获过就没有可释放的 */
  }
};

/** 骨架态点骨：选中 + 起"拖骨"。返回 true 表示这件事已经处理完（B7d / B7e）。 */
function grabBone(deps: PointerDeps, island: Island, event: PointerEvent, point: Pt): boolean {
  const { stage, view, pose } = deps;
  // 与 `drawBones` 同一个 focus：**看得见的骨才点得中**（B7i），否则画面上只有三根，
  // 点在空白处却选中了另一只实例的骨，那就是最坏的一种"说不清改谁"。
  const aiming = island.frame() ?? frameAt(stage, island.t(), { edit: true });
  const focus = focusOf(stage, aiming, timelineStore.get().selection);
  const bone = hitBone(stage, aiming, view.current, point.x, point.y, { focus });
  if (bone === null) return false;

  dispatchSession({ k: 'select.bone', id: bone.instance, bone: bone.bone });
  // 按下不动 = 只选中；挪超过 1° 才算在转（松手时才判）。
  const frame = frameAt(stage, island.t(), { edit: true });
  const joint = jointOf(stage, frame, view.current, bone);
  const deg0 = frame.instances.find((item) => item.id === bone.instance)?.structure[bone.bone] ?? 0;
  if (joint !== null) {
    pose.current = { ref: bone, joint, ang0: angleOf(joint, point), deg0, deg: deg0 };
    capture(island, event);
  }
  return true;
}

/**
 * 装配态点"选中骨的末端"：起拖改 `ang/len`（draw 的 `test_drag_bone_end_changes_length_and_undo`）。
 *
 * 只在 `edit` 态生效：骨架态点骨是"选中"（B8c1），装配态点末端才是"改形状"——
 * 与 draw 的"骨架树只做选择，改骨切到装配"同一条。
 */
function grabEnd(deps: PointerDeps, island: Island, event: PointerEvent, point: Pt): boolean {
  const { stage, view, end } = deps;
  const aiming = island.frame() ?? frameAt(stage, island.t(), { edit: true });
  // 选中的骨优先；没选中就从"点在哪根骨上"认——点在末端 10px 内才继续，比"必须先选骨"
  // 少一步（draw 靠骨架树选中，我们没有骨树列表，只能让"点末端"自己带出目标）。
  const ref =
    timelineStore.get().selection.bones[0] ?? hitBone(stage, aiming, view.current, point.x, point.y, { tolerance: END_HIT });
  if (ref === null) return false;
  const instance = aiming.instances.find((item) => item.id === ref.instance);
  const proto = instance === undefined ? undefined : stage.prototypes.find((item) => item.kind === instance.proto);
  if (instance === undefined || proto === undefined) return false;
  const node = boneTreeOf(proto).find((item) => item.id === ref.bone);
  const len0 = node?.len ?? 0;
  // 零长的骨拖末端没有"每单位几像素"可算，等它先有长度（draw 的默认子骨长分支也是这条路）。
  if (len0 < 1e-6) return false;

  const joint = jointOf(stage, aiming, view.current, ref);
  const tip = tipOf(stage, aiming, view.current, ref);
  if (joint === null || tip === null) return false;
  if (Math.hypot(point.x - tip.x, point.y - tip.y) > END_HIT) return false;

  const scale = Math.hypot(tip.x - joint.x, tip.y - joint.y) / len0;
  if (!(scale > 0)) return false;
  const deg0 = angleOf(joint, tip);
  end.current = {
    ref,
    kind: instance.proto,
    joint,
    len0,
    deg0,
    scale,
    pose: instance.structure,
    len: len0,
    deg: deg0,
  };
  dispatchSession({ k: 'select.bone', id: ref.instance, bone: ref.bone });
  capture(island, event);
  return true;
}

/** 点中一个实例时的分派：Shift 只加选、骨架态不选中、其余进拖动。 */
function grabInstance(deps: PointerDeps, island: Island, event: PointerEvent, point: Pt, hit: string): void {
  const { drag } = deps;
  // 绑定拾取优先于一切（B8c2）：pick 期间点实例 = 绑，**不进选中**。
  // 抄 draw 的 `test_instances_are_not_selectable_until_bind_pick`：点完 `bindPick` 为 null、`binds` 已写。
  // 组要整组一起绑（`test_bind_pick_on_group_binds_all_members`）：展开按**对象态**语义算，
  // 不管此刻在哪个态——draw 的 pick 本来就只在对象态发起。
  const pick = timelineStore.get().bindPick;
  if (pick !== null) {
    const groups = sceneStore.get().scene?.groups ?? NO_GROUPS;
    const at = island.t();
    void deps.bindTo(clipAt(deps.stage, at).clip.id, expandGroups('object', [hit], groups), pick.bones);
    deps.bindHover.current = null;
    dispatchSession({ k: 'bind.cancel' });
    return;
  }
  // 骨架态点部件 = 什么都不做（B8c1）。抄 draw 的 `test_instances_are_not_selectable_until_bind_pick`：
  // 普通骨架态点实例之后 `shapeId` 仍是 `None`。骨架态里唯一允许改选中集的点击是"点骨"，
  // 唯一允许碰实例的点击是"绑定拾取"（上面的分支）——两者都不是"选中这个实例"。
  // B7d 曾在这里"点实例 = 选它第一根 `pose:` 骨"，那是替用户猜他要哪根骨，draw 没有这条。
  if (timelineStore.get().mode === 'skeleton') return;
  if (event.shiftKey) {
    // Shift 只改选中，不起拖：加选时手还在动，直接进拖动会拖错一组。
    dispatchSession({ k: 'select', id: hit, additive: true });
    return;
  }
  const before = timelineStore.get().selection;
  if (!before.shapes.includes(hit)) dispatchSession({ k: 'select', id: hit });
  // 起拖快照取"点完之后"的选中：按住一个没选中的实例，先选中它、再拖它。
  drag.current = dragStart(timelineStore.get().selection.shapes, point);
  capture(island, event);
}

function onDown(deps: PointerDeps, event: PointerEvent): void {
  const island = deps.island();
  if (island === null) return;
  // 中键（或 Alt+左键）= 平移视图：不选中、不框选，只挪画布。
  if (event.button === 1 || (event.button === 0 && event.altKey)) {
    deps.pan.current = toCanvasPoint(island.canvas, event);
    event.preventDefault();
    return;
  }
  if (event.button !== 0) return;
  const point = toCanvasPoint(island.canvas, event);
  // 骨架态先点骨：骨是这一态真正被操作的东西，落在部件上才回落到"无操作"（B8c1）。
  // **绑定拾取期间不认骨**（B8c2）：这一刻唯一的操作目标是"点一个实例"，点在骨上却改成选骨，
  // 用户就会遇到"按了绑定、点下去变成选中了 fore"——手测第一次就是这么撞上的。
  if (timelineStore.get().bindPick === null && timelineStore.get().mode === 'skeleton' && grabBone(deps, island, event, point)) return;
  // 装配态先认"选中骨的末端"（B8d3）：这是改结构的入口，比"拖实例"更具体。
  if (timelineStore.get().bindPick === null && timelineStore.get().mode === 'edit' && grabEnd(deps, island, event, point)) return;

  const hit = island.hitAll(point.x, point.y)[0] ?? null;
  if (hit !== null) {
    grabInstance(deps, island, event, point, hit);
    return;
  }
  // 绑定拾取时点空白 = 退出 pick（一次点击要么绑上、要么放弃），不框选也不清空选中。
  if (timelineStore.get().bindPick !== null) {
    dispatchSession({ k: 'bind.cancel' });
    deps.bindHover.current = null;
    island.render(island.t(), deps.chrome());
    return;
  }
  // 空白：开框选。Shift 在空白上不清空已选（加选的下一次点击才是意图）。
  deps.bandStart.current = point;
  deps.band.current = { x: point.x, y: point.y, w: 0, h: 0 };
  capture(island, event);
}

function onMove(deps: PointerDeps, event: PointerEvent): void {
  const island = deps.island();
  if (island === null) return;
  const point = toCanvasPoint(island.canvas, event);

  const held = deps.pan.current;
  if (held !== null) {
    deps.view.current = panBy(deps.view.current, point.x - held.x, point.y - held.y);
    deps.pan.current = point;
    island.render(island.t(), deps.chrome());
    return;
  }
  // 绑定拾取期间只做一件事：把"指针停在谁身上"记下来（draw 的 `bindHot`），别的一概不碰。
  if (timelineStore.get().bindPick !== null) {
    const over = island.hitAll(point.x, point.y)[0] ?? null;
    if (deps.bindHover.current !== over) {
      deps.bindHover.current = over;
      island.render(island.t(), deps.chrome());
    }
    return;
  }
  const dragged = deps.drag.current;
  if (dragged !== null) {
    deps.drag.current = dragTo(dragged, point);
    island.render(island.t(), deps.chrome());
    return;
  }
  const bone = deps.pose.current;
  if (bone !== null) {
    bone.deg = bone.deg0 + angleOf(bone.joint, point) - bone.ang0;
    deps.aim.current = { joint: bone.joint, pointer: point, deg: bone.deg };
    island.render(island.t(), deps.chrome());
    return;
  }
  const tip = deps.end.current;
  if (tip !== null) {
    tip.deg = angleOf(tip.joint, point);
    tip.len = Math.max(0, Math.hypot(point.x - tip.joint.x, point.y - tip.joint.y) / tip.scale);
    deps.aim.current = { joint: tip.joint, pointer: point, deg: tip.deg };
    island.render(island.t(), deps.chrome());
    return;
  }
  const from = deps.bandStart.current;
  if (from === null) return;
  deps.band.current = normRect(from, point);
  island.render(island.t(), deps.chrome());
}

/** 松手：拖实例 / 拖骨 / 框选，三选一；每次最多落一条 `/op`。 */
function onUp(deps: PointerDeps, event: PointerEvent): void {
  const island = deps.island();
  if (island === null) return;
  const { stage } = deps;

  if (deps.pan.current !== null) {
    deps.pan.current = null;
    return;
  }

  const dragged = deps.drag.current;
  if (dragged !== null) {
    deps.drag.current = null;
    release(island, event);
    // 先把拖影撤掉，再决定要不要落盘：写盘失败时画面不能停在"看起来已经挪了"。
    island.render(island.t(), deps.chrome());
    if (isDrag(dragged)) {
      const at = island.t();
      const frame = frameAt(stage, at, { edit: timelineStore.get().mode !== 'object' });
      const depth = frame.instances.find((item) => item.id === dragged.ids[0])?.depth ?? 1;
      void deps.commitMove(clipAt(stage, at).clip.id, dragged.ids, worldDeltaOf(stage, at, dragPx(dragged), depth));
    }
    return;
  }

  const bone = deps.pose.current;
  if (bone !== null) {
    deps.pose.current = null;
    deps.aim.current = null;
    release(island, event);
    island.render(island.t(), deps.chrome());
    if (Math.abs(bone.deg - bone.deg0) > 1) {
      const at = island.t();
      void deps.commitPose(clipAt(stage, at).clip.id, {
        instance: bone.ref.instance,
        bone: bone.ref.bone,
        deg: bone.deg,
        at: clipAt(stage, at).local,
      });
    }
    return;
  }

  const tip = deps.end.current;
  if (tip !== null) {
    deps.end.current = null;
    deps.aim.current = null;
    release(island, event);
    island.render(island.t(), deps.chrome());
    // 同一套"真拖才算"的门槛：转 1° 或长了 1 像素以上才写盘，原地点一下不算改。
    if (Math.abs(tip.deg - tip.deg0) > 1 || Math.abs(tip.len - tip.len0) * tip.scale > 1) {
      void deps.commitEnd(tip.kind, tip.ref.bone, tip.deg, tip.len, tip.pose);
    }
    return;
  }

  const from = deps.bandStart.current;
  if (from === null) return;
  deps.bandStart.current = null;
  const rect = deps.band.current;
  deps.band.current = null;
  if (rect !== null && rect.w > DRAG_MIN_PX && rect.h > DRAG_MIN_PX) {
    const at = island.t();
    const frame = frameAt(stage, at, { edit: timelineStore.get().mode !== 'object' });
    const boxes = frame.instances.map((item) => ({
      id: item.id,
      box: screenBoxOf(stage, at, item.box, undefined, item.depth),
    }));
    dispatchSession({ k: 'select.box', ids: boxSelect(rect, boxes) });
  } else if (island.hitAll(from.x, from.y).length === 0) {
    // 原地按一下空白（没拖出框）= 清空选中，与 draw 的"点空白取消"同义。
    dispatchSession({ k: 'select.clear' });
  }
  release(island, event);
  island.render(island.t(), deps.chrome());
}

export function createPointer(deps: PointerDeps): PointerHandlers {
  return {
    down: (event) => onDown(deps, event),
    move: (event) => onMove(deps, event),
    up: (event) => onUp(deps, event),
  };
}
