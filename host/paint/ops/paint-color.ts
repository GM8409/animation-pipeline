// 实例属性的颜色：画布存的是字面量颜色，UI 要拆成「色块 + 透明度」。
//
// draw 的 `view/color.js` 支持 token / #rgb / #rrggbb / rgb() / rgba()；我们没有调色板，
// 只处理字面量。透明度写回 `rgba()`，alpha=1 时仍写 hex，避免数据里多一层无意义括号。
export interface Rgba {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
}

const clamp255 = (value: number): number => Math.min(255, Math.max(0, Math.round(value)));

/** 解析颜色；认不出返回 null（UI 回退到默认色，不把非法串写进文档）。 */
export function parseColor(value: string | undefined): Rgba | null {
  if (value === undefined) return null;
  const text = value.trim().toLowerCase();
  if (text === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(text);
  if (hex !== null) {
    const raw = hex[1]!;
    const full = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw;
    return {
      r: parseInt(full.slice(0, 2), 16),
      g: parseInt(full.slice(2, 4), 16),
      b: parseInt(full.slice(4, 6), 16),
      a: 1,
    };
  }
  const rgb = /^rgba?\(([^)]+)\)$/.exec(text);
  if (rgb === null) return null;
  const nums = rgb[1]!.split(',').map((part) => Number(part.trim()));
  if (nums.length < 3 || nums.some((n) => !Number.isFinite(n))) return null;
  return { r: clamp255(nums[0]!), g: clamp255(nums[1]!), b: clamp255(nums[2]!), a: Math.min(1, Math.max(0, nums[3] ?? 1)) };
}

export function toHex6(color: Rgba): string {
  return `#${[color.r, color.g, color.b].map((n) => clamp255(n).toString(16).padStart(2, '0')).join('')}`;
}

/** 用同一个色相改透明度：1 → `#rrggbb`，其余 → `rgba(...)`。 */
export function withAlpha(value: string | undefined, alpha: number, fallback = '#e8e8ef'): string {
  const parsed = parseColor(value) ?? parseColor(fallback)!;
  const a = Math.min(1, Math.max(0, alpha));
  return a >= 1 ? toHex6(parsed) : `rgba(${parsed.r},${parsed.g},${parsed.b},${Number(a.toFixed(3))})`;
}
