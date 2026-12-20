// 宿主 UI 注册表：展示取数（色块 / 类型短词 / 面板归属）按画法穷尽，新增类型漏登记会编译报错。
import { describe, expect, it } from 'vitest';
import { PART_KIND_META } from '../../contract/schema/part-kinds.ts';
import { PART_UI, partSummaryOf, partSwatchOf, partUiOf } from '../../host/paint/ops/part-view.ts';

describe('part-view', () => {
  it('PART_UI 覆盖四种画法，面板归属 / 标签 / 说明一并登记', () => {
    expect(Object.keys(PART_UI).sort()).toEqual(['media', 'paint', 'shape', 'text']);
    expect(partUiOf({ type: 'shape', fill: '#fff' })).toMatchObject({ label: '图形', panel: 'shape' });
    expect(partUiOf({ type: 'paint', strokes: [] })).toMatchObject({ label: '手绘', panel: 'paint' });
    expect(partUiOf({ type: 'text', text: 'hi', fontSize: 12 })).toMatchObject({ label: '文字', panel: 'none' });
    expect(partUiOf({ type: 'media', src: 'a.png' })).toMatchObject({ label: '图片', panel: 'none' });
    expect(partUiOf({ type: 'paint', strokes: [] }).note).toContain('手绘实例是一组笔迹');
  });

  it('PART_UI 与契约 PART_KIND_META 键集 / 标签同源对齐', () => {
    expect(Object.keys(PART_UI).sort()).toEqual(Object.keys(PART_KIND_META).sort());
    for (const kind of Object.keys(PART_KIND_META) as (keyof typeof PART_KIND_META)[]) {
      expect(PART_UI[kind].label).toBe(PART_KIND_META[kind].label);
    }
  });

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