// Ctrl+滚轮缩放的档位算术：一格 1.25 倍，夹在 30–600 px/s。
import { describe, expect, it } from 'vitest';
import { zoomed } from '../../host/app/docks/use-track-zoom.ts';

describe('zoomed', () => {
  it('放大一格是 1.25 倍', () => {
    expect(zoomed(240, 1)).toBe(300);
  });

  it('缩小一格是 1/1.25，并且取整（data-px 要能断言）', () => {
    expect(zoomed(240, -1)).toBe(192);
  });

  it('顶到 600 就不再涨', () => {
    expect(zoomed(500, 1)).toBe(600);
    expect(zoomed(600, 1)).toBe(600);
  });

  it('退到 30 就不再掉', () => {
    expect(zoomed(36, -1)).toBe(30);
    expect(zoomed(32, -1)).toBe(30);
    expect(zoomed(30, -1)).toBe(30);
  });

  it('一格一格滚回去能回到出发值附近（不漂）', () => {
    let px = 120;
    for (let i = 0; i < 5; i += 1) px = zoomed(px, 1);
    for (let i = 0; i < 5; i += 1) px = zoomed(px, -1);
    expect(Math.abs(px - 120)).toBeLessThanOrEqual(6);
  });
});