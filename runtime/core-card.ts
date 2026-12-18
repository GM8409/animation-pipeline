// 剪辑区固有卡片的几何换算（纯函数，画布 / 面板 / 命中 / 适配共用）。
//
// 卡片局部坐标以自身中心为原点：宽高独立，圆角夹到短边的一半。
import type { CoreCard } from '../contract/schema/clip-core.ts';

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