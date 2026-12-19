// 图层行展示取数：纯函数从 paint 画法算出色块与类型短词，新增类型由穷尽 switch 兜住。
import { describe, expect, it } from 'vitest';
import { partSummaryOf, partSwatchOf } from '../../host/paint/ops/part-view.ts';

describe('part-view', () => {
  it('色块按画法取自己的颜色，缺省用默认蓝', () => {
    expect(partSwatchOf(undefined)).toBe('#5b7fae');
    expect(partSwatchOf({ type: 'paint', strokes: [{ color: '#ff0000' }] } as never)).toBe('#ff0000');
    expect(partSwatchOf({ type: 'shape', fill: '#00ff00' } as never)).toBe('#00ff00');
    expect(partSwatchOf({ type: 'shape', stroke: '#0000ff' } as never)).toBe('#0000ff');
    expect(partSwatchOf({ type: 'text', fill: '#123456' } as never)).toBe('#123456');
    expect(partSwatchOf({ type: 'media' } as never)).toBe('#5b7fae');
  });

  it('类型短词：手绘报笔数、几何报点 / 面 / 盒形，文字和图片取契约短名', () => {
    expect(partSummaryOf({ type: 'paint', strokes: [{}, {}] } as never)).toBe('2 笔');
    expect(partSummaryOf({ type: 'shape', points: [[0, 0], [1, 1]], faces: [[0, 0, 1]] } as never)).toBe('1 面');
    expect(partSummaryOf({ type: 'shape', points: [[0, 0], [1, 1]] } as never)).toBe('2 点');
    expect(partSummaryOf({ type: 'shape', radius: 4 } as never)).toBe('圆角');
    expect(partSummaryOf({ type: 'shape' } as never)).toBe('矩形');
    expect(partSummaryOf({ type: 'text', text: 'hi' } as never)).toBe('文字');
    expect(partSummaryOf({ type: 'media' } as never)).toBe('图片');
  });
});