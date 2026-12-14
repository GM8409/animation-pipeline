// 标注的画笔：`point` 现在真的会画出来（箭头），而不只是进账本。
//
// 旧 player 的笔法是现成的（`insts/gfx.js` 的 `ring` / `spotlight`），这里只借两件事：
// **金色一套**（`#ffc857`）与"线宽按世界单位给，跟着缩放走"。不借的是 spotlight——
// 那是"只留一个人"，和剪辑页"压暗不抢戏"的取舍无关，等真的需要遮罩通道时再谈。
//
// 这一层只碰像素：所有函数吃 `InstanceView`，不进 `callHash`（`frameAt` 里没有它们的位置），
// 所以箭头怎么画都不会让基线帧漂。
import type { Box, InstanceView, Raster } from '../contract/types.ts';

/** 标注色：与旧 player 同一支金，换色不是顺手的事（全片统一）。 */
export const MARK_COLOR = '#ffc857';

const HEAD = 12;

const centerOf = (box: Box): { x: number; y: number } => ({ x: box.x + box.w / 2, y: box.y + box.h / 2 });

/**
 * 从盒子中心朝 `toward` 射出去，落回盒子边上的那一点。
 *
 * 为什么不用中心：中心发出去的那半截会盖在卡片自己的画面上——"指向"变成"穿过"。
 */
export function edgeToward(box: Box, toward: { x: number; y: number }): { x: number; y: number } {
  const c = centerOf(box);
  const dx = toward.x - c.x;
  const dy = toward.y - c.y;
  if (dx === 0 && dy === 0) return c;
  // 与四条边求交，取参数最小的那一侧（先碰到哪条边就从哪条边出去）。
  const tx = dx === 0 ? Infinity : box.w / 2 / Math.abs(dx);
  const ty = dy === 0 ? Infinity : box.h / 2 / Math.abs(dy);
  const k = Math.min(tx, ty);
  return { x: c.x + dx * k, y: c.y + dy * k };
}

/** 箭头的 SVG path：一条线 + 两笔头（头长固定，不随距离缩放，短箭头也不糊成一团）。 */
export function arrowPath(from: { x: number; y: number }, to: { x: number; y: number }, head = HEAD): string {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  const line = `M ${from.x} ${from.y} L ${to.x} ${to.y}`;
  if (len < 1) return line;
  const ux = dx / len;
  const uy = dy / len;
  const h = Math.min(head, len * 0.6);
  const bx = to.x - ux * h;
  const by = to.y - uy * h;
  const nx = -uy * h * 0.45;
  const ny = ux * h * 0.45;
  return `${line} M ${bx + nx} ${by + ny} L ${to.x} ${to.y} L ${bx - nx} ${by - ny}`;
}

/** 一条指向的落点：目标实例在场就用它的盒心，目标写成世界点就直接用。 */
function targetOf(target: string | { x: number; y: number }, byId: ReadonlyMap<string, InstanceView>): { x: number; y: number } | null {
  if (typeof target !== 'string') return target;
  const view = byId.get(target);
  if (view === undefined) return null;
  return centerOf(view.box);
}

/**
 * 画这一帧所有的指向箭头。调用方已经把它摆进世界坐标系（与实例同一套 translate/scale）。
 *
 * 目标不在场就**不画**（不是画到原点）：`point` 指向一个还没出场的实例，是数据顺序问题，
 * 画一条飞到原点的线只会让人以为渲染坏了。
 */
export function drawArrows(
  raster: Raster,
  views: readonly InstanceView[],
  opts: { readonly only?: ReadonlySet<string>; readonly alpha?: number } = {},
): number {
  const byId = new Map(views.map((view) => [view.id, view]));
  let drawn = 0;
  for (const view of views) {
    const relation = view.relation;
    if (relation === undefined) continue;
    if (opts.only !== undefined && !opts.only.has(view.id)) continue;
    if (view.alpha <= 0.01) continue;
    const to = targetOf(relation.target, byId);
    if (to === null) continue;
    const from = edgeToward(view.box, to);
    raster.save();
    raster.alpha((opts.alpha ?? 1) * Math.min(1, view.alpha));
    raster.path(arrowPath(from, to), { stroke: MARK_COLOR, lineWidth: 3 });
    raster.restore();
    drawn += 1;
  }
  return drawn;
}