// CSS 颜色的解析与格式化（#rgb/#rgba/#rrggbb/#rrggbbaa 与 rgb()/rgba()）。
//
// 卡片填充与转场颜色插值共用同一套解析口径（一份事实一处定义）；解析不了的 CSS 颜色名返回 null。
export interface Rgba {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
}

export function parseColor(raw: string): Rgba | null {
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
  const channel = (part: string): number =>
    part.endsWith('%') ? (Number(part.slice(0, -1)) / 100) * 255 : Number(part);
  const r = channel(parts[0] as string);
  const g = channel(parts[1] as string);
  const b = channel(parts[2] as string);
  const a =
    parts[3] === undefined ? 1 : parts[3].endsWith('%') ? Number(parts[3].slice(0, -1)) / 100 : Number(parts[3]);
  if (![r, g, b, a].every((value) => Number.isFinite(value))) return null;
  return { r, g, b, a };
}

export function formatColor(c: Rgba): string {
  return `rgba(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}, ${Number(c.a.toFixed(3))})`;
}