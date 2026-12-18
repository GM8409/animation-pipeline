// 时间轴行序 ↔ 图层 z 序：第一行 = 最前层，数据 instances[0] = 最后层。
import { describe, expect, it } from 'vitest';
import { displayIndexOf, moveDisplayRow, nearestRowBandIndex, rowAtY, rowsOf } from '../../host/clip/clip-z';

const data = [{ id: 'back' }, { id: 'mid' }, { id: 'front' }];

describe('rowsOf / displayIndexOf', () => {
  it('显示行是数据数组反转；第一行是最后一个（最前层）', () => {
    expect(rowsOf(data).map((item) => item.id)).toEqual(['front', 'mid', 'back']);
    expect(displayIndexOf(data, 'front')).toBe(0);
    expect(displayIndexOf(data, 'back')).toBe(2);
    expect(displayIndexOf(data, 'missing')).toBe(-1);
  });
});

describe('moveDisplayRow', () => {
  it('把第一行（最前）拖到最后 = 数据数组末尾元素挪到下标 0', () => {
    expect(moveDisplayRow(data, 0, 2).map((item) => item.id)).toEqual(['front', 'back', 'mid']);
    // 反转回显示顺序：[front, back, mid] → [mid, back, front]？验证：数据 mid, back, front 显示 = front, back, mid
    expect(rowsOf(moveDisplayRow(data, 0, 2)).map((item) => item.id)).toEqual(['mid', 'back', 'front']);
  });

  it('中间行上下挪、原地 / 越界夹取、不原地改原数组', () => {
    // 显示 [front, mid, back]：mid 上移到第一行 → 显示 [mid, front, back] → 数据 [back, front, mid]
    expect(moveDisplayRow(data, 1, 0).map((item) => item.id)).toEqual(['back', 'front', 'mid']);
    // back 上移到第二行 → 显示 [front, back, mid] → 数据 [mid, back, front]
    expect(moveDisplayRow(data, 2, 1).map((item) => item.id)).toEqual(['mid', 'back', 'front']);
    expect(moveDisplayRow(data, 1, 1).map((item) => item.id)).toEqual(['back', 'mid', 'front']);
    expect(moveDisplayRow(data, 0, 99).map((item) => item.id)).toEqual(['front', 'back', 'mid']);
    expect(data.map((item) => item.id)).toEqual(['back', 'mid', 'front']);
    expect(moveDisplayRow([{ id: 'only' }], 0, 0).map((item) => item.id)).toEqual(['only']);
  });
});

describe('nearestRowBandIndex', () => {
  it('按实际行带吸回最近行：行内优先该行，行高不等也能正确落位，越界夹在首尾', () => {
    const bands = [
      { top: 100, bottom: 126 },
      { top: 126, bottom: 166 },
      { top: 166, bottom: 192 },
    ];
    expect(nearestRowBandIndex(bands, 108)).toBe(0);
    expect(nearestRowBandIndex(bands, 125)).toBe(0);
    expect(nearestRowBandIndex(bands, 127)).toBe(1);
    expect(nearestRowBandIndex(bands, 160)).toBe(1);
    expect(nearestRowBandIndex(bands, 170)).toBe(2);
    expect(nearestRowBandIndex(bands, 50)).toBe(0);
    expect(nearestRowBandIndex(bands, 400)).toBe(2);
    expect(nearestRowBandIndex([], 120)).toBe(0);
  });
});

describe('rowAtY', () => {
  it('按行高四舍五入落到最近行并夹在 [0, count-1]', () => {
    expect(rowAtY(0, 30, 3)).toBe(0);
    expect(rowAtY(14, 30, 3)).toBe(0);
    expect(rowAtY(16, 30, 3)).toBe(1);
    expect(rowAtY(60, 30, 3)).toBe(2);
    expect(rowAtY(-100, 30, 3)).toBe(0);
    expect(rowAtY(999, 30, 3)).toBe(2);
    expect(rowAtY(50, 30, 1)).toBe(0);
  });
});