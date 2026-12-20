// 剪辑区固有卡片的几何换算与填充/描边参数（纯函数，画布 / 面板 / 命中 / 适配 / 成片共用）。
//
// 卡片局部坐标以自身中心为原点：宽高独立，圆角夹到短边的一半。
import type { CoreCard } from '../contract/schema/clip-core.ts';

export interface CardBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

interface Rgba {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
}

/** 卡片在实例局部坐标里的包围盒（中心 = 实例 placement 中心 = (0,0)）。 */
export function cardBoxOf(card: CoreCard): CardBox {
  return { x: -card.width / 2, y: -card.height / 2, w: card.width, h: card.height };
}

/** 渲染用圆角：不能超过短边的一半。 */
export function cardRadiusOf(card: CoreCard): number {
  return Math.min(Math.max(card.radius, 0), Math.min(card.width, card.height) / 2);
}

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

/** 解析 #rgb/#rgba/#rrggbb/#rrggbbaa 与 rgb()/rgba()；其他 CSS 颜色名返回 null。 */
function parseColor(raw: string): Rgba | null {
  const text = raw.trim();
  const hex = /^#([0-9a-f]+)$/i.exec(text)?.[1];
  if (hex !== undefined) {
    const read = (start: number, len: number): number =>
      len === 1
        ? parseInt(hex.slice(start, start + 1) + hex.slice(start, start + 1), 16)
        : parseInt(hex.slice(start, start + 2), 16);
    if (hex.length === 3) return { r: read(0, 1), g: read(1, 1), b: read(2, 1), a: 1 };
    if (hex.length === 4) return { r: read(0, 1), g: read(1, 1), b: read(2, 1), a: read(3, 1) / 255 };
    if (hex.length === 6) return { r: read(0, 2), g: read(2, 2), b: read(4, 2), a: 1 };
    if (hex.length === 8) return { r: read(0, 2), g: read(2, 2), b: read(4, 2), a: read(6, 2) / 255 };
    return null;
  }
  const fn = /^rgba?\(([^)]+)\)$/i.exec(text)?.[1];
  if (fn === undefined) return null;
  const parts = fn
    .split(/[\s,/]+/)
    .map((part) => part.trim())
    .filter((part) => part !== '');
  if (parts.length < 3) return null;
  const channel = (part: string): number => (part.endsWith('%') ? (Number(part.slice(0, -1)) / 100) * 255 : Number(part));
  const r = channel(parts[0] as string);
  const g = channel(parts[1] as string);
  const b = channel(parts[2] as string);
  const a = parts[3] === undefined ? 1 : parts[3].endsWith('%') ? Number(parts[3].slice(0, -1)) / 100 : Number(parts[3]);
  if (![r, g, b, a].every((value) => Number.isFinite(value))) return null;
  return { r, g, b, a };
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