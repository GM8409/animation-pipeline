// 颜色只做 UI 需要的两件事：拆出 alpha、按 alpha 写回字面量。
// 认不出的串不写进文档，避免“面板看起来改了、渲染还是旧色”。
import { describe, expect, it } from 'vitest';
import { parseColor, toHex6, withAlpha } from '../../host/paint/ops/paint-color.ts';

describe('实例属性颜色', () => {
  it('hex / 短 hex / rgba / transparent 都认', () => {
    expect(parseColor('#fff')).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(parseColor('#1c2431')).toEqual({ r: 28, g: 36, b: 49, a: 1 });
    expect(parseColor('rgba(28, 36, 49, 0.5)')).toEqual({ r: 28, g: 36, b: 49, a: 0.5 });
    expect(parseColor('transparent')).toEqual({ r: 0, g: 0, b: 0, a: 0 });
    expect(parseColor('not-a-color')).toBeNull();
  });

  it('改 alpha 保留色相：1 回 hex，其余写 rgba', () => {
    expect(withAlpha('#1c2431', 1)).toBe('#1c2431');
    expect(withAlpha('#1c2431', 0.5)).toBe('rgba(28,36,49,0.5)');
    expect(toHex6({ r: 28, g: 36, b: 49, a: 0.2 })).toBe('#1c2431');
  });
});
