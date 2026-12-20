// 剪辑区固有卡片的几何换算与填充/描边参数（纯函数，画布 / 面板 / 命中 / 适配 / 成片共用）。
//
// 卡片局部坐标以自身中心为原点：宽高独立，圆角夹到短边的一半。
import type { CoreCard } from '../contract/schema/clip-core.ts';
import { parseColor } from './color.ts';
import { clamp01 } from './time.ts';

export interface CardBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** 卡片在实例局部坐标里的包围盒（中心 = 实例 placement 中心 = (0,0)）。 */
export function cardBoxOf(card: CoreCard): CardBox {
  return { x: -card.width / 2, y: -card.height / 2, w: card.width, h: card.height };
}

/** 渲染用圆角：不能超过短边的一半。 */
export function cardRadiusOf(card: CoreCard): number {
  return Math.min(Math.max(card.radius, 0), Math.min(card.width, card.height) / 2);
}

/** 卡片有效填充不透明度 0..1：fillOpacity 优先；旧 fillTransparent / transparent / none 折算为 0。 */
export function cardFillOpacity(card: CoreCard): number {
  if (card.fillOpacity !== undefined && Number.isFinite(card.fillOpacity)) return clamp01(card.fillOpacity);
  if (card.fillTransparent === true || card.fill === 'transparent' || card.fill === 'none') return 0;
  return 1;
}

/** 是否完全透明填充：有效不透明度为 0（只描边，不画面）。 */
export function cardFillTransparent(card: CoreCard): boolean {
  return cardFillOpacity(card) <= 0;
}

/** 把填充色叠上 0..1 不透明度（半透明时输出 rgba，保持描边不受影响）。 */
function withOpacity(color: string, opacity: number): string {
  if (opacity >= 1) return color;
  const c = parseColor(color);
  if (c === null) return color;
  return `rgba(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}, ${Number((c.a * opacity).toFixed(3))})`;
}

/** 卡片实际要画的填充色；完全不透明返回原色，半透明叠成 rgba，完全透明返回 undefined（只描边）。 */
export function cardFillOf(card: CoreCard): string | undefined {
  const opacity = cardFillOpacity(card);
  if (opacity <= 0 || card.fill === 'transparent' || card.fill === 'none') return undefined;
  return withOpacity(card.fill, opacity);
}

/** 虚线边线的节距（局部坐标单位）；实线或没描边时返回 undefined。 */
export function cardDashOf(card: CoreCard): readonly number[] | undefined {
  if (card.borderStyle !== 'dashed' || card.borderWidth <= 0) return undefined;
  const w = card.borderWidth;
  return [Math.max(6, w * 4), Math.max(5, w * 3)];
}