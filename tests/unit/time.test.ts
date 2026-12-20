// 缓动枚举与采样口径：hold 归 runtime/time.ts 的 eased 管，采样器不再各自特判。
import { describe, expect, it } from 'vitest';
import { CoreEaseSchema } from '../../contract/schema/clip-core.ts';
import { sampleKeyed } from '../../runtime/sample.ts';
import { EASES, eased } from '../../runtime/time.ts';

describe('runtime/time 缓动枚举', () => {
  it('EASES 与契约的 CoreEaseSchema 三值一一对齐（漏一个就会静默分叉）', () => {
    expect([...EASES].sort()).toEqual([...CoreEaseSchema.options].sort());
  });

  it('hold 整段映射为 0：进度 0 / 0.5 / 1 都停在起点', () => {
    expect(eased('hold', 0)).toBe(0);
    expect(eased('hold', 0.5)).toBe(0);
    expect(eased('hold', 1)).toBe(0);
  });

  it('linear / inOut / 缺省 口径不变', () => {
    expect(eased('linear', 0.25)).toBe(0.25);
    expect(eased(undefined, 0.25)).toBe(0.25);
    expect(eased('inOut', 0.25)).toBe(0.15625);
  });

  it('sampleKeyed 走 eased 后：hold 段保持前值，段尾才跳到下一帧', () => {
    const keys = [
      { t: 0, v: 10, ease: 'hold' as const },
      { t: 2, v: 30 },
    ];
    expect(sampleKeyed(keys, 1, (k) => k.v, (a, b, p) => a + (b - a) * p)).toBe(10);
    expect(sampleKeyed(keys, 1.999, (k) => k.v, (a, b, p) => a + (b - a) * p)).toBe(10);
    expect(sampleKeyed(keys, 2, (k) => k.v, (a, b, p) => a + (b - a) * p)).toBe(30);
  });
});