// 运行时 part-kind 注册表：画法穷尽、按实例细化能力位（含 shape 的 path / 无点集差异）。
import { describe, expect, it } from 'vitest';
import type { Part } from '../../contract/schema/fig.ts';
import { PART_KINDS, partAbilitiesOf, partKindOf } from '../../runtime/interpreters/part-kind.ts';

const part = (paint: Part['paint']): Part =>
  ({ id: 'p', box: { x: 0, y: 0, w: 10, h: 10 }, paint }) as Part;

describe('part-kind 运行时注册表', () => {
  it('四种画法都有登记项，缺项会编译报错', () => {
    expect(Object.keys(PART_KINDS).sort()).toEqual(['media', 'paint', 'shape', 'text']);
    expect(partKindOf({ type: 'text', text: 'hi', fontSize: 12 })).toBe(PART_KINDS.text);
  });

  it('shape 有显式点集：几何 / 权重 / 纹理 / 变换 / 样式全开', () => {
    const caps = partAbilitiesOf(part({ type: 'shape', points: [[0, 0], [10, 0], [10, 10]] }));
    expect(caps).toMatchObject({
      geometry: true, brushEdit: true, strokes: true, weights: true, texture: true,
      rebox: true, rotate: true, scale: true, style: true, palette: true,
    });
  });

  it('shape 紧凑矩形（无 points）：仍可改盒 / 旋转 / 缩放 / 挂笔 / 样式，但几何与权重关闭', () => {
    const caps = partAbilitiesOf(part({ type: 'shape', fill: '#fff' }));
    expect(caps).toMatchObject({
      geometry: false, weights: false, texture: true, rebox: true, rotate: true, scale: true,
      brushEdit: true, strokes: true, style: true, palette: true,
    });
  });

  it('shape path：只保留笔迹 / 样式 / 色板，几何与几何变换都关闭', () => {
    const caps = partAbilitiesOf(part({ type: 'shape', path: 'M0 0 L1 1' }));
    expect(caps).toMatchObject({
      geometry: false, weights: false, texture: false, rebox: false, rotate: false, scale: false,
      brushEdit: true, strokes: true, style: true, palette: true,
    });
  });

  it('手绘 / 文字 / 图片：只开各自支持的能力', () => {
    expect(partAbilitiesOf(part({ type: 'paint', strokes: [] }))).toMatchObject({
      geometry: false, brushEdit: true, strokes: true, weights: false, texture: false,
      rebox: true, rotate: true, scale: false, style: false, palette: true,
    });
    expect(partAbilitiesOf(part({ type: 'text', text: 'hi', fontSize: 12 }))).toMatchObject({
      geometry: false, brushEdit: false, strokes: false, weights: false, texture: false,
      rebox: true, rotate: false, scale: false, style: false, palette: true,
    });
    expect(partAbilitiesOf(part({ type: 'media', src: 'a.png' }))).toMatchObject({
      geometry: false, brushEdit: false, strokes: false, weights: false, texture: false,
      rebox: true, rotate: false, scale: false, style: false, palette: false,
    });
  });
});