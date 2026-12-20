// 剪辑画布选中带骨 fig 实例时的骨架叠加层 + 直接调姿态的命中 / IK 链选择。
//
// 口径：只在选中的实例上画骨（非选中不显示）；骨链跟随基础变换（中心 / 旋转 / 缩放）与当前骨姿态走，
// 和实例本体共用同一套取景换算（projectPoint），保证缩放平移后骨与画面不漂。
import type { Raster } from '../../contract/types.ts';
import type { Prototype } from '../../contract/schema/prototype.ts';
import type { CoreTransform } from '../../contract/schema/clip-core.ts';
import { boneSticksOf } from '../../runtime/bones.ts';
import { ikChainToTail, poseAfterLocalDrag, solvePoseTo } from '../../runtime/pose.ts';
import { centerOf } from './clip-ops.ts';
import { projectPoint } from './clip-scale.ts';
import type { ScreenPoint, View } from './clip-scale.ts';

const BONE = '#39d98a';
const BONE_SELECTED = '#ffd166';
const JOINT = '#2a8a5c';
const JOINT_SELECTED = '#ffd166';
const HALO = 'rgba(10, 14, 19, 0.72)';
const LABEL = '#d7f7e6';
const LABEL_BG = 'rgba(10, 14, 19, 0.78)';
const LABEL_FONT = '11px ui-sans-serif, system-ui, sans-serif';
const LABEL_FONT_SELECTED = '600 11px ui-sans-serif, system-ui, sans-serif';
const JOINT_R = 4.5;
const LABEL_STEP = 16;
/** 命中半径（屏幕像素）：关节 10px，骨段 7px（与绘画台骨架态同一口径）。 */
const JOINT_HIT_PX = 10;
const SEGMENT_HIT_PX = 7;

export interface BoneOverlayState {
  readonly base: CoreTransform;
  readonly pose: Readonly<Record<string, number>>;
}

export interface ScreenStick {
  readonly id: string;
  readonly a: ScreenPoint;
  readonly b: ScreenPoint;
}

export interface SelectedBoneHit {
  /** 命中的骨（关节 = 该骨末端；骨段 = 该骨本身）。 */
  readonly bone: string;
  /** FK 旋转支点（屏幕坐标）：始终是该骨起点 stick.a；命中的末端关节不是支点。 */
  readonly pivot: ScreenPoint;
  readonly kind: 'joint' | 'segment';
}

/** 原型在当前姿态下的骨链，换算到画布屏幕坐标（画骨与命中共用这一份）。 */
export function screenSticksOf(proto: Prototype, state: BoneOverlayState, view: View): readonly ScreenStick[] {
  if (proto.engine !== 'fig') return [];
  const sticks = boneSticksOf(proto, state.pose);
  if (sticks.length === 0) return [];
  const center = centerOf(proto);
  return sticks.map((stick) => ({
    id: stick.id,
    a: projectPoint({ x: stick.x1, y: stick.y1 }, state.base, center, view),
    b: projectPoint({ x: stick.x2, y: stick.y2 }, state.base, center, view),
  }));
}

function segDist(point: ScreenPoint, a: ScreenPoint, b: ScreenPoint): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(point.x - a.x, point.y - a.y);
  const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / len2));
  return Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy));
}

/**
 * 命中选中实例的骨架：骨末端关节优先（拖末端转该骨；共享关节先命中父骨末端 = 转父骨，与绘画台一致），
 * 其次骨段（拖骨身转该骨）。起点只作为父骨末端 / 支点，不单独抢命中（根骨起点是枢轴）。
 * 零长骨没有骨段，只按关节圆点命中（拖零长根骨可带动整副骨链）。
 * 无论命中关节还是骨段，返回的 pivot 都是这根骨的起点（绕骨根转，不是绕鼠标下的末端转）。
 */
export function hitSelectedBone(proto: Prototype, state: BoneOverlayState, point: ScreenPoint, view: View): SelectedBoneHit | null {
  const sticks = screenSticksOf(proto, state, view);
  let bestJoint: { readonly bone: string; readonly pivot: ScreenPoint; readonly d: number } | null = null;
  for (const stick of sticks) {
    const d = Math.hypot(point.x - stick.b.x, point.y - stick.b.y);
    if (d <= JOINT_HIT_PX && (bestJoint === null || d < bestJoint.d)) {
      bestJoint = { bone: stick.id, pivot: stick.a, d };
    }
  }
  if (bestJoint !== null) return { bone: bestJoint.bone, pivot: bestJoint.pivot, kind: 'joint' };
  let bestSegment: { readonly bone: string; readonly pivot: ScreenPoint; readonly d: number } | null = null;
  for (const stick of sticks) {
    if (Math.hypot(stick.b.x - stick.a.x, stick.b.y - stick.a.y) <= 0.5) continue;
    const d = segDist(point, stick.a, stick.b);
    if (d <= SEGMENT_HIT_PX && (bestSegment === null || d < bestSegment.d)) {
      bestSegment = { bone: stick.id, pivot: stick.a, d };
    }
  }
  return bestSegment === null ? null : { bone: bestSegment.bone, pivot: bestSegment.pivot, kind: 'segment' };
}

/**
 * 拖这根骨是否走 IK：
 * - 必须拖的是骨末端关节（不是骨段）；
 * - 原型自带 `ik.chain` 时只在链尾 / 链启用时走它（与绘画台设的 IK 链一致）；
 * - 原型没有 IK 链时，只有拖真正的链尾关节才自动成链（中间骨走 FK，不把前缀误当 IK 链）。
 */
export function ikChainForDrag(proto: Prototype, boneId: string, jointHit: boolean): readonly string[] {
  if (!jointHit || proto.engine !== 'fig') return [];
  const configured = proto.ik;
  if (configured !== undefined) {
    if (configured.enabled === false) return [];
    const chain = configured.chain;
    if (chain.length < 2 || chain[chain.length - 1] !== boneId) return [];
    return chain;
  }
  return ikChainToTail(proto, boneId);
}

/** 拖骨一步的输入：FK 沿用按下时的支点 / 起始角；IK 的 `pose` 必须是上一帧解算结果（绘画台同口径）。 */
export interface BoneDragStepInput {
  readonly proto: Prototype;
  readonly pose: Readonly<Record<string, number>>;
  readonly mode: 'fk' | 'ik';
  readonly boneId: string;
  readonly chain: readonly string[];
  readonly fk: { readonly p0: number; readonly pivot: ScreenPoint; readonly from: ScreenPoint };
  /** 指针当前的局部坐标（原型局部）。 */
  readonly to: ScreenPoint;
}

export interface BoneDragStepResult {
  /** 这一步之后的完整姿态（作为下一步 IK 的起点）。 */
  readonly pose: Record<string, number>;
  /** 只含这次改动的骨角度，用于落帧 / 静态姿态 / 预览。 */
  readonly patch: Record<string, number>;
}

/**
 * 拖骨一步的纯计算（剪辑区画布直拖用）：
 * - IK：在**当前姿态**上做 CCD 增量迭代——与绘画台 `canvas-pointer-move` 完全一致；
 *   不能每次从按下时的起始姿态重算，否则 CCD 重新收敛 / 跨 ±180 会让中段骨剧烈摆动、手感忽强忽弱。
 * - FK：绕该骨起点，在按下时的骨角上累加指针角度差。
 */
export function boneDragStep(input: BoneDragStepInput): BoneDragStepResult {
  if (input.mode === 'ik') {
    const solved = solvePoseTo(input.proto, input.pose, input.chain, input.to);
    const patch: Record<string, number> = {};
    for (const bone of input.chain) patch[bone] = solved[bone] ?? 0;
    return { pose: solved, patch };
  }
  const value = poseAfterLocalDrag(input.fk.p0, input.fk.pivot, input.fk.from, input.to);
  return { pose: { ...input.pose, [input.boneId]: value }, patch: { [input.boneId]: value } };
}

interface DrawnBone {
  readonly id: string;
  readonly a: ScreenPoint;
  readonly b: ScreenPoint;
  readonly zero: boolean;
  readonly on: boolean;
}

/** 骨名小胶囊：起在同一关节上的骨上下错开，不叠字；选中骨标签用琥珀描边、最后画。 */
function drawBoneLabels(raster: Raster, drawn: readonly DrawnBone[]): void {
  // 骨名：起在同一关节上的骨（典型是零长根骨 + 第一根子骨）上下错开，不叠字；选中骨标签用琥珀描边。
  const slots = new Map<string, number>();
  const labels = drawn.map((item) => {
    const key = `${Math.round(item.a.x)},${Math.round(item.a.y)}`;
    const slot = slots.get(key) ?? 0;
    slots.set(key, slot + 1);
    const width = raster.measureText ? raster.measureText(item.id, LABEL_FONT) : item.id.length * 6.2;
    return { item, width, x: item.a.x + 8, y: item.a.y - 13 - slot * LABEL_STEP };
  });
  for (const label of [...labels.filter((entry) => !entry.item.on), ...labels.filter((entry) => entry.item.on)]) {
    const { item, width, x, y } = label;
    if (item.on) {
      raster.rect(x - 4, y - 8, width + 10, 16, BONE_SELECTED, 4);
      raster.rect(x - 3, y - 7, width + 8, 14, 'rgba(26, 21, 10, 0.94)', 3);
    } else {
      raster.rect(x - 3, y - 7, width + 8, 14, LABEL_BG, 3);
    }
    raster.text(item.id, x + 1, y, {
      align: 'left',
      font: item.on ? LABEL_FONT_SELECTED : LABEL_FONT,
      color: item.on ? BONE_SELECTED : LABEL,
    });
  }
}

/** 在已画好的实例上叠一层骨架：深色描边打底 + 绿骨 + 关节圆点 + 骨名小胶囊；选中骨用琥珀加粗。 */
export function drawSelectedBones(
  raster: Raster,
  proto: Prototype,
  state: BoneOverlayState,
  view: View,
  selectedBone: string | null = null,
): void {
  const projected = screenSticksOf(proto, state, view);
  if (projected.length === 0) return;
  const drawn = projected.map((stick) => ({
    id: stick.id,
    a: stick.a,
    b: stick.b,
    zero: Math.hypot(stick.b.x - stick.a.x, stick.b.y - stick.a.y) <= 0.5,
    on: stick.id === selectedBone,
  }));
  const plain = drawn.filter((item) => !item.on);
  const picked = drawn.filter((item) => item.on);

  // 先铺深色描边，再压骨本体：压在亮色 / 深色部件上都能看清；选中骨最后画在最上层。
  for (const item of drawn) {
    if (item.zero) continue;
    raster.path(`M${item.a.x.toFixed(2)} ${item.a.y.toFixed(2)} L${item.b.x.toFixed(2)} ${item.b.y.toFixed(2)}`, {
      stroke: HALO,
      lineWidth: item.on ? 7 : 5.2,
    });
  }
  for (const item of plain) {
    if (item.zero) continue;
    raster.path(`M${item.a.x.toFixed(2)} ${item.a.y.toFixed(2)} L${item.b.x.toFixed(2)} ${item.b.y.toFixed(2)}`, {
      stroke: BONE,
      lineWidth: 2.6,
    });
  }
  for (const item of picked) {
    if (item.zero) continue;
    raster.path(`M${item.a.x.toFixed(2)} ${item.a.y.toFixed(2)} L${item.b.x.toFixed(2)} ${item.b.y.toFixed(2)}`, {
      stroke: BONE_SELECTED,
      lineWidth: 4.2,
    });
  }

  // 关节圆点（同一点只画一次，避免父骨末端与子骨起点叠出深色一圈）；选中骨两端用琥珀放大。
  const joints = new Map<string, { readonly p: ScreenPoint; on: boolean }>();
  const joint = (p: ScreenPoint, on: boolean): void => {
    const key = `${Math.round(p.x * 2)},${Math.round(p.y * 2)}`;
    const had = joints.get(key);
    if (had === undefined) joints.set(key, { p, on });
    else if (on) had.on = true;
  };
  for (const item of drawn) {
    joint(item.a, item.on);
    joint(item.b, item.on);
  }
  const jointList = [...joints.values()].sort((x, y) => Number(x.on) - Number(y.on));
  for (const item of jointList) {
    const r = item.on ? JOINT_R + 1.5 : JOINT_R;
    raster.rect(item.p.x - r - 1.2, item.p.y - r - 1.2, (r + 1.2) * 2, (r + 1.2) * 2, HALO, r + 1.2);
    raster.rect(item.p.x - r, item.p.y - r, r * 2, r * 2, item.on ? JOINT_SELECTED : JOINT, r);
  }

  drawBoneLabels(raster, drawn);
}