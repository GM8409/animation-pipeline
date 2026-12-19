// 契约部件类型元数据：穷尽 Paint 的每种画法，能力位只在这里定义。
import { describe, expect, it } from 'vitest';
import { PART_KIND_META, partKindMetaOf } from '../../contract/schema/part-kinds.ts';

describe('PART_KIND_META', () => {
  it('四种画法都有登记项，能力位与当前工具面一致', () => {
    expect(Object.keys(PART_KIND_META).sort()).toEqual(['media', 'paint', 'shape', 'text']);
    expect(partKindMetaOf({ type: 'shape' })).toMatchObject({ geometry: true, brushEdit: true, strokes: true, weights: true, texture: true });
    expect(partKindMetaOf({ type: 'paint' })).toMatchObject({ geometry: false, brushEdit: true, strokes: true, weights: false, texture: false });
    expect(partKindMetaOf({ type: 'text' })).toMatchObject({ geometry: false, brushEdit: false, strokes: false, weights: false, texture: false });
    expect(partKindMetaOf({ type: 'media' })).toMatchObject({ geometry: false, brushEdit: false, strokes: false, weights: false, texture: false });
  });

  it('标签是图层行 / 提示用的可读短名', () => {
    expect(partKindMetaOf({ type: 'shape' }).label).toBe('图形');
    expect(partKindMetaOf({ type: 'paint' }).label).toBe('手绘');
    expect(partKindMetaOf({ type: 'text' }).label).toBe('文字');
    expect(partKindMetaOf({ type: 'media' }).label).toBe('图片');
  });
});