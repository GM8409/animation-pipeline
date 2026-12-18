// B8m · 归点叠加层：骨架压暗 / 骨缓冲 / 前置轮廓 / 点状态 / 笔刷预览
//
// 从 `PaintCanvas` 切出来：这里只吃世界坐标、视图与权重视图，不读 proto、不写盘。
// 颜色与半径照 draw 的 `drawWeightOverlay` / `drawBoneBuffer` / `drawPreOutlines`。
import type { Stick, BoneNode } from '../../../runtime/bones.ts';
import type { WeightView } from '../../../runtime/weights.ts';
import type { Viewport } from '../../viewport.ts';
import { brushIndicesAt } from '../../../runtime/weights.ts';

const BONE_PALETTE = ['#f6c177', '#7ec8e3', '#c3a6ff', '#8fe3a2', '#ff9f9f', '#ffd97a', '#9fb8ff'];

function boneColorAt(tree: readonly BoneNode[], bone: string): string {
  const index = tree.findIndex((item) => item.id === bone);
  return BONE_PALETTE[(index < 0 ? 0 : index) % BONE_PALETTE.length]!;
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string | null, stroke: string | null): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  if (fill !== null) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke !== null) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
}

/** 骨架线：非选中骨压到 12%，选中骨琥珀，其余橙红；不画父子 / 绑定虚线。 */
export function drawWeightSticks(ctx: CanvasRenderingContext2D, sticks: readonly Stick[], cam: Viewport, selected: string | null): void {
  for (const stick of sticks) {
    const on = stick.id === selected;
    const x1 = stick.x1 * cam.scale + cam.ox;
    const y1 = stick.y1 * cam.scale + cam.oy;
    const x2 = stick.x2 * cam.scale + cam.ox;
    const y2 = stick.y2 * cam.scale + cam.oy;
    ctx.save();
    ctx.globalAlpha = on || selected === null ? 1 : 0.12;
    ctx.beginPath();
    ctx.strokeStyle = on ? '#ffce6e' : '#f08a5d';
    ctx.lineWidth = on ? 4 : 2.5;
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.beginPath();
    ctx.fillStyle = on ? '#ffce6e' : '#f08a5d';
    ctx.arc(x1, y1, on ? 6 : 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

/** 当前骨的自动影响缓冲区：一条半透明胶囊 + 两端虚线圆。 */
export function drawBoneBuffer(
  ctx: CanvasRenderingContext2D,
  stick: Stick | null,
  wtR: number,
  unit: number,
  cam: Viewport,
): void {
  if (stick === null || wtR <= 0) return;
  const x1 = stick.x1 * cam.scale + cam.ox;
  const y1 = stick.y1 * cam.scale + cam.oy;
  const x2 = stick.x2 * cam.scale + cam.ox;
  const y2 = stick.y2 * cam.scale + cam.oy;
  const r = Math.max(4, wtR * unit * cam.scale);
  ctx.save();
  ctx.strokeStyle = 'rgba(255,206,110,.05)';
  ctx.lineWidth = r * 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,206,110,.34)';
  ctx.lineWidth = 1.2;
  ctx.setLineDash([4, 5]);
  ctx.beginPath();
  ctx.arc(x1, y1, r, 0, Math.PI * 2);
  ctx.moveTo(x2 + r, y2);
  ctx.arc(x2, y2, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/** 变形前轮廓：静止点环虚线，便于看裂缝与不跟随。 */
export function drawPreOutlines(ctx: CanvasRenderingContext2D, view: WeightView, cam: Viewport): void {
  ctx.save();
  ctx.strokeStyle = 'rgba(160,190,220,.38)';
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 4]);
  for (const part of view.parts) {
    if (part.points.length < 2) continue;
    ctx.beginPath();
    part.points.forEach((point, index) => {
      const x = point.x * cam.scale + cam.ox;
      const y = point.y * cam.scale + cam.oy;
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.stroke();
  }
  ctx.restore();
}

export interface WeightOverlayOptions {
  readonly view: WeightView;
  readonly cam: Viewport;
  readonly tree: readonly BoneNode[];
  readonly bone: string | null;
  readonly unit: number;
  readonly active: boolean;
  readonly sel: { readonly part: string; readonly indices: readonly number[] } | null;
  readonly hover: { readonly part: string; readonly index: number } | null;
  readonly brushAt: { readonly x: number; readonly y: number } | null;
  readonly radius: number;
  readonly showBuffer: boolean;
  readonly showPreOutline: boolean;
  /** 静息骨架段，只有当前骨那一段用于缓冲区。 */
  readonly restStick: Stick | null;
  /** 骨多选：缓冲区按这一组骨各画一圈（draw 的「骨架共同能力」）。 */
  readonly bones?: readonly string[];
  /** 当前姿态下的骨段（多骨缓冲用）；缺省退回 `restStick`。 */
  readonly sticks?: readonly Stick[];
  /** 作用域内部件 id 集合：只画这些部件的点状态 / 前置轮廓（draw `shapeInSpace`）；null / 缺省 = 全部。 */
  readonly visiblePartIds?: ReadonlySet<string> | null;
}

/** 作用域过滤：visiblePartIds 给定时只保留集合内的部件。 */
function scopedParts(view: WeightView, visiblePartIds: ReadonlySet<string> | null | undefined): WeightView['parts'] {
  if (visiblePartIds === null || visiblePartIds === undefined) return view.parts;
  return view.parts.filter((part) => visiblePartIds.has(part.id));
}

/** 点位 / 预览 / hover / 刷圈；骨架与缓冲区由调用方按开关先画。 */
export function drawWeightPoints(ctx: CanvasRenderingContext2D, options: WeightOverlayOptions): void {
  const { view, cam, tree, active, sel, hover, brushAt, radius } = options;
  for (const part of scopedParts(view, options.visiblePartIds)) {
    const preview = active && brushAt !== null ? brushIndicesAt(part.points, brushAt.x, brushAt.y, radius) : [];
    for (const point of part.points) {
      const x = point.x * cam.scale + cam.ox;
      const y = point.y * cam.scale + cam.oy;
      if (point.state === 'off') {
        ctx.strokeStyle = 'rgba(255,110,100,.95)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x - 4.5, y - 4.5);
        ctx.lineTo(x + 4.5, y + 4.5);
        ctx.moveTo(x + 4.5, y - 4.5);
        ctx.lineTo(x - 4.5, y + 4.5);
        ctx.stroke();
      } else if (point.state === 'one') {
        dot(ctx, x, y, 3.4, boneColorAt(tree, point.weights[0]!.bone), 'rgba(245,248,252,.92)');
      } else {
        let dominant = point.weights[0]!;
        for (const weight of point.weights) if (weight.w > dominant.w) dominant = weight;
        dot(ctx, x, y, 2.0 + 1.4 * dominant.w, 'rgba(20,24,32,.35)', boneColorAt(tree, dominant.bone));
        ctx.fillStyle = '#eef3f9';
        ctx.font = '9px system-ui, sans-serif';
        ctx.fillText(String(point.weights.length), x + 5, y - 4);
      }
      if (preview.includes(point.index)) {
        ctx.beginPath();
        ctx.arc(x, y, 6, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,206,110,.9)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
      if (active && hover !== null && hover.part === part.id && hover.index === point.index) {
        ctx.beginPath();
        ctx.arc(x, y, 8, 0, Math.PI * 2);
        ctx.setLineDash([2, 3]);
        ctx.strokeStyle = '#eef3f9';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }
  if (active && brushAt !== null) {
    ctx.beginPath();
    ctx.arc(
      brushAt.x * cam.scale + cam.ox,
      brushAt.y * cam.scale + cam.oy,
      Math.max(6, radius * cam.scale),
      0,
      Math.PI * 2,
    );
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = 'rgba(255,206,110,.85)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

/** 只画骨缓冲与前置轮廓：骨架态（姿态）用它，不叠点状态。 */
export function drawWeightMarks(ctx: CanvasRenderingContext2D, options: {
  readonly view: WeightView;
  readonly cam: Viewport;
  readonly tree: readonly BoneNode[];
  readonly bone: string | null;
  readonly unit: number;
  readonly showBuffer: boolean;
  readonly showPreOutline: boolean;
  readonly restStick: Stick | null;
  readonly bones?: readonly string[];
  readonly sticks?: readonly Stick[];
  readonly visiblePartIds?: ReadonlySet<string> | null;
}): void {
  const { view, cam, tree, bone, unit, showBuffer, showPreOutline, visiblePartIds } = options;
  if (showBuffer) {
    const ids = options.bones !== undefined && options.bones.length > 0 ? options.bones : (bone === null ? [] : [bone]);
    for (const id of ids) {
      const node = tree.find((item) => item.id === id) ?? null;
      const stick = options.sticks?.find((item) => item.id === id) ?? (id === bone ? options.restStick : null);
      drawBoneBuffer(ctx, stick, node?.wtR ?? 0, unit, cam);
    }
  }
  if (showPreOutline) {
    const scoped = scopedParts(view, visiblePartIds);
    drawPreOutlines(ctx, { ...view, parts: scoped }, cam);
  }
}

/** 完整叠加层：缓冲区 / 前置轮廓 / 骨架压暗 / 点。 */
export function drawWeightOverlay(ctx: CanvasRenderingContext2D, sticks: readonly Stick[], options: WeightOverlayOptions): void {
  drawWeightMarks(ctx, { ...options, sticks });
  drawWeightSticks(ctx, sticks, options.cam, options.bone);
  drawWeightPoints(ctx, options);
}
