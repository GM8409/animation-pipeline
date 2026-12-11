// B4b · 摄像区换算：看世界的矩形、手柄命中、拖角（对角固定）、像素→世界
import { describe, expect, it } from 'vitest';
import { handleAt, moveRect, resizeRect, worldDelta, worldOf } from '../../host/cam/world.ts';

const cam = { x: -960, y: -540, w: 1920, h: 1080 };
const card = { x: -360, y: -100, w: 320, h: 200 };

describe('worldOf · 实例 ∪ 视口', () => {
  it('ratio 0：就是并集，一个像素不多', () => {
    expect(worldOf([card], cam, 0)).toEqual({ x: -960, y: -540, w: 1920, h: 1080 });
  });

  it('ratio 0.05：按并集最长边外扩 5%（1920 × 0.05 = 96，四边各 96）', () => {
    expect(worldOf([card], cam, 0.05)).toEqual({ x: -1056, y: -636, w: 2112, h: 1272 });
  });

  it('实例跑出视口：世界跟着扩，不会把实例裁在外面', () => {
    const far = { x: 2000, y: 2000, w: 100, h: 100 };
    const world = worldOf([card, far], cam, 0);
    expect(world.x + world.w).toBe(2100);
    expect(world.y + world.h).toBe(2100);
  });
});

describe('handleAt · 角优先，框内是 move', () => {
  const box = { x: 100, y: 100, w: 200, h: 100 };

  it('四个角各命中一次', () => {
    expect(handleAt({ x: 100, y: 100 }, box)).toBe('nw');
    expect(handleAt({ x: 300, y: 100 }, box)).toBe('ne');
    expect(handleAt({ x: 100, y: 200 }, box)).toBe('sw');
    expect(handleAt({ x: 300, y: 200 }, box)).toBe('se');
  });

  it('框内（远离角）是 move', () => {
    expect(handleAt({ x: 200, y: 150 }, box)).toBe('move');
  });

  it('框外 null：不猜"最近的那个"', () => {
    expect(handleAt({ x: 0, y: 0 }, box)).toBeNull();
  });

  it('角与框内重叠时角优先（贴角 5 px 仍是缩放，不是平移）', () => {
    expect(handleAt({ x: 105, y: 105 }, box, 10)).toBe('nw');
  });
});

describe('resizeRect · 拖角时对角固定', () => {
  const box = { x: 0, y: 0, w: 100, h: 100 };

  it('se 拖 (+20,+10)：只长宽高，原点不动', () => {
    expect(resizeRect(box, 'se', 20, 10)).toEqual({ x: 0, y: 0, w: 120, h: 110 });
  });

  it('nw 拖 (+20,+10)：原点右移下移，右下角仍是 (100,100)', () => {
    const next = resizeRect(box, 'nw', 20, 10);
    expect(next).toEqual({ x: 20, y: 10, w: 80, h: 90 });
    expect(next.x + next.w).toBe(100);
    expect(next.y + next.h).toBe(100);
  });

  it('nw 拖过头：钳到 min，右下角一点没动', () => {
    const next = resizeRect(box, 'nw', 500, 500, { min: 1 });
    expect(next).toEqual({ x: 99, y: 99, w: 1, h: 1 });
    expect(next.x + next.w).toBe(100);
    expect(next.y + next.h).toBe(100);
  });

  it('ne / sw 的另一个轴保持不动', () => {
    expect(resizeRect(box, 'ne', 10, 10)).toEqual({ x: 0, y: 10, w: 110, h: 90 });
    expect(resizeRect(box, 'sw', 10, 10)).toEqual({ x: 10, y: 0, w: 90, h: 110 });
  });
});

describe('resizeRect · 锁定宽高比（todo-5 验收 4）', () => {
  const box = { x: 0, y: 0, w: 1600, h: 900 };

  it('se 拖 (+400,+10)：宽为主，高由 16/9 推出来，误差 < 1e-6', () => {
    const next = resizeRect(box, 'se', 400, 10, { aspect: 16 / 9 });
    expect(next.w).toBe(2000);
    expect(next.w / next.h).toBeCloseTo(16 / 9, 9);
  });

  it('nw 拖 : 对角 (1600,900) 不动，且比例保持', () => {
    const next = resizeRect(box, 'nw', 200, 0, { aspect: 16 / 9 });
    expect(next.x + next.w).toBeCloseTo(1600, 6);
    expect(next.y + next.h).toBeCloseTo(900, 6);
    expect(next.w / next.h).toBeCloseTo(16 / 9, 9);
  });

  it('给了 aspect 但一次都没拖：原样返回（锁定 ≠ 强制矫正）', () => {
    const odd = { x: 0, y: 0, w: 1000, h: 1000 };
    expect(resizeRect(odd, 'se', 0, 0, { aspect: 16 / 9 })).toEqual(odd);
  });
});

describe('moveRect / worldDelta', () => {
  it('平移不改尺寸', () => {
    expect(moveRect({ x: 0, y: 0, w: 10, h: 20 }, 5, -5)).toEqual({ x: 5, y: -5, w: 10, h: 20 });
  });

  it('像素 → 世界：除以缩放，只此一处', () => {
    expect(worldDelta(100, 2)).toBe(50);
    expect(worldDelta(0.5, 0.25)).toBe(2);
  });

  it('缩放为 0 抛错：静默除零会得到 Infinity 矩形', () => {
    expect(() => worldDelta(10, 0)).toThrow(/缩放必须为正/);
  });
});
