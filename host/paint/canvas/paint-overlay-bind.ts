// 绑定指示虚线（draw `view/render.js:660-815`）：
//   - 每根有绑定关系的骨各画一条：骨段中点 → 实例盒中心，虚线 [2,4] rgba(242,160,123,.34)；
//   - 对象态选中实例：骨中点画深底琥珀描边钉（r 3.6），从每根绑定骨各连一条；
//   - 骨架覆盖层（对象态选中骨 / 编辑·骨 / 骨架态）：作用域内所有绑定关系都画，
//     骨中点画琥珀实心点（r 2.4），有绑定实例的骨段垫柔和光晕。
// 不是只连一节骨：part.bone（基准骨）+ binds（多骨） + wts 里所有参与权重的骨都各有一条。
//
// 只吃世界几何与选择集，不读写盘。
import type { Viewport } from '../../viewport.ts';
import type { Stick } from '../../../runtime/bones.ts';
import type { Box } from '../../../contract/types.ts';
import type { Part } from '../../../contract/fig-types.ts';
import type { Obb } from './paint-canvas-rotate.ts';

/** 一块实例绑定的全部骨（基准骨 + 多骨关系 + 有权重的骨）。 */
export function boundBonesOf(part: Part): readonly string[] {
  const out = new Set<string>();
  if (part.bone !== undefined) out.add(part.bone);
  for (const id of part.binds ?? []) out.add(id);
  for (const row of part.wts ?? []) {
    if (row === null) continue;
    for (const item of row) if (item.w > 0) out.add(item.bone);
  }
  return [...out];
}

/** 一条绑定连线：实例 → 骨（世界几何由 boxes / sticks 查）。 */
export interface BindLink {
  readonly part: string;
  readonly bone: string;
}

export interface BindLinkStyle {
  /** 对象态选中实例：骨中点画深底描边钉（draw `bindLinkAnchors`）。 */
  readonly pin?: boolean;
  /** 骨架覆盖层：骨中点画琥珀实心点。 */
  readonly dot?: boolean;
  /** 有绑定实例的骨段垫柔和光晕。 */
  readonly halo?: boolean;
  /** 光晕跳过的骨（已被选中高亮的骨自己不垫）。 */
  readonly skipHaloFor?: readonly string[];
}

const LINK_LINE = 'rgba(242,160,123,.34)';
const LINK_PIN_STROKE = '#f2a07b';
const LINK_DOT = 'rgba(242,160,123,.85)';
const LINK_HALO = 'rgba(242,160,123,.18)';

/** 逐根绑定骨画「骨段中点 → 盒中心」的虚线；按 draw 的颜色 / 线宽 / 钉点。 */
export function drawBindLinks(
  ctx: CanvasRenderingContext2D,
  boxes: readonly { readonly id: string; readonly box: Box }[],
  sticks: readonly Stick[],
  links: readonly BindLink[],
  cam: Viewport,
  style: BindLinkStyle = {},
): void {
  if (links.length === 0) return;
  const toScreen = (x: number, y: number): readonly [number, number] => [x * cam.scale + cam.ox, y * cam.scale + cam.oy];
  const boneLink = links.filter((link) => sticks.some((s) => s.id === link.bone) && boxes.some((b) => b.id === link.part));
  if (boneLink.length === 0) return;
  const boneIds = [...new Set(boneLink.map((link) => link.bone))];
  const stickOf = (id: string): Stick | undefined => sticks.find((item) => item.id === id);
  const boxOf = (id: string): Box | undefined => boxes.find((item) => item.id === id)?.box;
  const midOf = (stick: Stick): readonly [number, number] => [(stick.x1 + stick.x2) / 2, (stick.y1 + stick.y2) / 2];

  ctx.save();
  if (style.halo === true) {
    const skip = new Set(style.skipHaloFor ?? []);
    ctx.strokeStyle = LINK_HALO;
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    for (const id of boneIds) {
      if (skip.has(id)) continue;
      const stick = stickOf(id);
      if (stick === undefined) continue;
      const [x1, y1] = toScreen(stick.x1, stick.y1);
      const [x2, y2] = toScreen(stick.x2, stick.y2);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
  }
  ctx.strokeStyle = LINK_LINE;
  ctx.lineWidth = 1;
  ctx.setLineDash([2, 4]);
  for (const link of boneLink) {
    const stick = stickOf(link.bone);
    const box = boxOf(link.part);
    if (stick === undefined || box === undefined) continue;
    const [bx, by] = midOf(stick);
    const [mx, my] = toScreen(bx, by);
    const [cx, cy] = toScreen(box.x + box.w / 2, box.y + box.h / 2);
    ctx.beginPath();
    ctx.moveTo(mx, my);
    ctx.lineTo(cx, cy);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  for (const id of boneIds) {
    const stick = stickOf(id);
    if (stick === undefined) continue;
    const [bx, by] = midOf(stick);
    const [mx, my] = toScreen(bx, by);
    if (style.pin === true) {
      ctx.beginPath();
      ctx.arc(mx, my, 3.6, 0, Math.PI * 2);
      ctx.fillStyle = '#12151b';
      ctx.fill();
      ctx.strokeStyle = LINK_PIN_STROKE;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    } else if (style.dot === true) {
      ctx.beginPath();
      ctx.arc(mx, my, 2.4, 0, Math.PI * 2);
      ctx.fillStyle = LINK_DOT;
      ctx.fill();
    }
  }
  ctx.restore();
}

// ── 绑定拾取指示（draw 的 `drawBindPick`）：来源逐个连到指针 / 合法候选 ──────────────

const PICK_LINE_VALID = 'rgba(255,206,110,.9)';
const PICK_LINE_EMPTY = 'rgba(242,160,123,.55)';

/** 世界坐标点（来源 / 目标 / 光标共用）。 */
export interface BindPickFrom {
  readonly x: number;
  readonly y: number;
}

/** 拾取指示的目标与候选（scene 算好世界坐标递进来，这里只画）。 */
export interface BindPickTarget {
  /** 连线终点：命中 = 目标中心；未命中 = 光标。 */
  readonly to: BindPickFrom;
  /** 命中合法目标（实例或骨）。 */
  readonly valid: boolean;
  /** 命中标签（`实例 · <name>` / `骨 · <id>`）；空 = 不画标签。 */
  readonly label: string;
  /** 命中实例的整组 OBB（黄色虚线框）；没命中 = null。 */
  readonly partObb: Obb | null;
  /** 命中的骨段（青色加粗高亮）；没命中 = null。 */
  readonly boneStick: Stick | null;
  /** 光标世界坐标（未命中十字丝 / 标签落点）。 */
  readonly cursor: BindPickFrom;
}

/** 实例盒中心（figPartBoxes 的 AABB 中心；取不到 = null）。 */
export function bindPartCenter(
  boxes: readonly { readonly id: string; readonly box: Box }[],
  id: string,
): BindPickFrom | null {
  const hit = boxes.find((item) => item.id === id);
  return hit === undefined ? null : { x: hit.box.x + hit.box.w / 2, y: hit.box.y + hit.box.h / 2 };
}

/** 骨中点（x1/x2、y1/y2 平均；取不到 = null）。 */
export function bindBoneMid(sticks: readonly Stick[], id: string): BindPickFrom | null {
  const hit = sticks.find((item) => item.id === id);
  return hit === undefined ? null : { x: (hit.x1 + hit.x2) / 2, y: (hit.y1 + hit.y2) / 2 };
}

/**
 * 拾取来源：'bone'（等点骨，捕获的是实例）= 已选实例盒中心；
 * 'part'（等点实例，捕获的是骨）= 已选骨中点。找不到几何的来源跳过。
 */
export function bindPickFroms(
  mode: 'bone' | 'part' | 'relChild' | 'relParent',
  parts: readonly string[],
  part: string | null,
  selBones: readonly string[],
  bone: string | null,
  boxes: readonly { readonly id: string; readonly box: Box }[],
  sticks: readonly Stick[],
): readonly BindPickFrom[] {
  if (mode === 'bone') {
    const ids = parts.length > 0 ? parts : (part === null ? [] : [part]);
    return ids.map((id) => bindPartCenter(boxes, id)).filter((p): p is BindPickFrom => p !== null);
  }
  const ids = selBones.length > 0 ? selBones : (bone === null ? [] : [bone]);
  return ids.map((id) => bindBoneMid(sticks, id)).filter((p): p is BindPickFrom => p !== null);
}

/**
 * draw 的 `drawBindPick`：来源逐个连到指针 / 合法候选；来源画深色描边圆；
 * 未命中在光标画十字丝；命中实例画黄色虚线 OBB、命中骨画青色加粗、旁侧画名称标签。
 */
export function drawBindPick(
  ctx: CanvasRenderingContext2D,
  froms: readonly BindPickFrom[],
  target: BindPickTarget,
  cam: Viewport,
  width: number,
): void {
  if (froms.length === 0) return;
  const toScreen = (p: BindPickFrom): readonly [number, number] => [p.x * cam.scale + cam.ox, p.y * cam.scale + cam.oy];
  ctx.save();
  ctx.setLineDash([5, 5]);
  ctx.lineWidth = 1.3;
  ctx.strokeStyle = target.valid ? PICK_LINE_VALID : PICK_LINE_EMPTY;
  const [tx, ty] = toScreen(target.to);
  for (const from of froms) {
    const [fx, fy] = toScreen(from);
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(tx, ty);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  // 来源标记圆：深色填、橙描边（draw 同）。
  for (const from of froms) {
    const [fx, fy] = toScreen(from);
    ctx.beginPath();
    ctx.arc(fx, fy, 4.2, 0, Math.PI * 2);
    ctx.fillStyle = '#12151b';
    ctx.fill();
    ctx.strokeStyle = '#f2a07b';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
  if (target.partObb !== null) drawBindPickBox(ctx, target.partObb, cam);
  if (target.boneStick !== null) drawBindPickBone(ctx, target.boneStick, cam);
  if (!target.valid) drawPickCrosshair(ctx, target.cursor, cam);
  if (target.valid && target.label !== '') drawPickLabel(ctx, target.label, target.cursor, cam, width);
  ctx.restore();
}

/** 命中实例的黄色虚线 OBB（draw 组合预览框的单件版；OBB 由 scene 用 groupObbOf 算好）。 */
function drawBindPickBox(ctx: CanvasRenderingContext2D, obb: Obb, cam: Viewport): void {
  ctx.save();
  ctx.translate(obb.cx * cam.scale + cam.ox, obb.cy * cam.scale + cam.oy);
  ctx.rotate((obb.rot * Math.PI) / 180);
  ctx.strokeStyle = PICK_LINE_VALID;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 4]);
  ctx.strokeRect(-obb.hw * cam.scale, -obb.hh * cam.scale, obb.hw * 2 * cam.scale, obb.hh * 2 * cam.scale);
  ctx.restore();
}

/** 命中骨：青色加粗段 + 两端关节点（draw 点骨拾取 bindHot 的观感）。 */
function drawBindPickBone(ctx: CanvasRenderingContext2D, stick: Stick, cam: Viewport): void {
  ctx.save();
  const x1 = stick.x1 * cam.scale + cam.ox;
  const y1 = stick.y1 * cam.scale + cam.oy;
  const x2 = stick.x2 * cam.scale + cam.ox;
  const y2 = stick.y2 * cam.scale + cam.oy;
  ctx.strokeStyle = '#7ec8e3';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.fillStyle = '#7ec8e3';
  for (const [x, y, r] of [[x1, y1, 6], [x2, y2, 5.5]] as const) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#12151b';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  ctx.restore();
}

/** 未命中的光标十字丝 ±8px（draw：未命中黄）。 */
function drawPickCrosshair(ctx: CanvasRenderingContext2D, cursor: BindPickFrom, cam: Viewport): void {
  const x = cursor.x * cam.scale + cam.ox;
  const y = cursor.y * cam.scale + cam.oy;
  ctx.strokeStyle = PICK_LINE_VALID;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(x - 8, y);
  ctx.lineTo(x + 8, y);
  ctx.moveTo(x, y - 8);
  ctx.lineTo(x, y + 8);
  ctx.stroke();
}

/** 命中名称标签：深色底 + 黄字，位置照 draw `drawBindPick`。 */
function drawPickLabel(
  ctx: CanvasRenderingContext2D,
  label: string,
  at: BindPickFrom,
  cam: Viewport,
  width: number,
): void {
  const x = at.x * cam.scale + cam.ox;
  const y = at.y * cam.scale + cam.oy;
  ctx.font = '11px ui-monospace, Consolas, monospace';
  const tw = ctx.measureText(label).width;
  const lx = Math.min(width - tw - 20, x + 13);
  const ly = Math.max(18, y - 12);
  ctx.fillStyle = 'rgba(18,21,27,.9)';
  ctx.fillRect(lx - 5, ly - 13, tw + 10, 19);
  ctx.fillStyle = '#ffd479';
  ctx.fillText(label, lx, ly);
}
