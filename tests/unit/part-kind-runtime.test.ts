// 运行时 part-kind 注册表：画法穷尽、按实例细化能力位（含 shape 的 path / 无点集差异）。
import { describe, expect, it } from 'vitest';
import type { Part } from '../../contract/schema/fig.ts';
import { PART_KIND_META, type PartKind } from '../../contract/schema/part-kinds.ts';
import { PART_KINDS, partAbilitiesOf, partKindOf, partPointsOf, partTextureOf } from '../../runtime/interpreters/part-kind.ts';

const part = (paint: Part['paint']): Part =>
  ({ id: 'p', box: { x: 0, y: 0, w: 10, h: 10 }, paint }) as Part;

const fullSamples: Record<PartKind, Part['paint']> = {
  shape: { type: 'shape', points: [[0, 0], [10, 0], [10, 10]] },
  paint: { type: 'paint', strokes: [] },
  text: { type: 'text', text: 'hi', fontSize: 12 },
  media: { type: 'media', src: 'a.png' },
};

describe('part-kind 运行时注册表', () => {
  it('四种画法都有登记项，缺项会编译报错', () => {
    expect(Object.keys(PART_KINDS).sort()).toEqual(['media', 'paint', 'shape', 'text']);
    expect(partKindOf({ type: 'text', text: 'hi', fontSize: 12 })).toBe(PART_KINDS.text);
  });

  it('PART_KINDS / RuntimeAbilities 与契约 PART_KIND_META 同源派生：键集与每个能力位逐一对齐', () => {
    const kinds = Object.keys(PART_KIND_META).sort();
    expect(Object.keys(PART_KINDS).sort()).toEqual(kinds);
    const metaAbilityKeys = Object.keys(PART_KIND_META.shape).filter((key) => key !== 'label').sort();
    for (const kind of kinds as PartKind[]) {
      expect(Object.keys(PART_KIND_META[kind]).filter((key) => key !== 'label').sort()).toEqual(metaAbilityKeys);
      const caps = partAbilitiesOf(part(fullSamples[kind]));
      expect(Object.keys(caps).sort()).toEqual(metaAbilityKeys);
      const { label: _label, ...global } = PART_KIND_META[kind];
      expect(caps).toEqual(global);
    }
  });

  it('shape 实例差异只在底表之上覆写 path / 无点集相关位', () => {
    const { label: _label, ...base } = PART_KIND_META.shape;
    expect(partAbilitiesOf(part({ type: 'shape', fill: '#fff' }))).toEqual({ ...base, geometry: false, weights: false });
    expect(partAbilitiesOf(part({ type: 'shape', path: 'M0 0 L1 1' }))).toEqual({
      ...base, geometry: false, mesh: false, weights: false, texture: false, rebox: false, rotate: false, scale: false,
    });
  });

  it('shape 有显式点集：几何 / 权重 / 纹理 / 变换 / 样式全开', () => {
    const caps = partAbilitiesOf(part({ type: 'shape', points: [[0, 0], [10, 0], [10, 10]] }));
    expect(caps).toMatchObject({
      geometry: true, mesh: true, brushEdit: true, strokes: true, weights: true, texture: true,
      rebox: true, rotate: true, scale: true, style: true, palette: true,
    });
  });

  it('shape 紧凑矩形（无 points）：仍可改盒 / 旋转 / 缩放 / 挂笔 / 样式，但几何与权重关闭', () => {
    const caps = partAbilitiesOf(part({ type: 'shape', fill: '#fff' }));
    expect(caps).toMatchObject({
      geometry: false, mesh: true, weights: false, texture: true, rebox: true, rotate: true, scale: true,
      brushEdit: true, strokes: true, style: true, palette: true,
    });
  });

  it('shape path：只保留笔迹 / 样式 / 色板，几何与几何变换都关闭', () => {
    const caps = partAbilitiesOf(part({ type: 'shape', path: 'M0 0 L1 1' }));
    expect(caps).toMatchObject({
      geometry: false, mesh: false, weights: false, texture: false, rebox: false, rotate: false, scale: false,
      brushEdit: true, strokes: true, style: true, palette: true,
    });
  });

  it('手绘 / 文字 / 图片：只开各自支持的能力', () => {
    expect(partAbilitiesOf(part({ type: 'paint', strokes: [] }))).toMatchObject({
      geometry: false, mesh: false, brushEdit: true, strokes: true, strokeOnly: true, weights: false, texture: false,
      rebox: true, rotate: true, scale: false, style: false, palette: true,
    });
    expect(partAbilitiesOf(part({ type: 'text', text: 'hi', fontSize: 12 }))).toMatchObject({
      geometry: false, mesh: false, brushEdit: false, strokes: false, strokeOnly: false, weights: false, texture: false,
      rebox: true, rotate: false, scale: false, style: false, palette: true,
    });
    expect(partAbilitiesOf(part({ type: 'media', src: 'a.png' }))).toMatchObject({
      geometry: false, mesh: false, brushEdit: false, strokes: false, strokeOnly: false, weights: false, texture: false,
      rebox: true, rotate: false, scale: false, style: false, palette: false,
    });
  });

  it('partPointsOf 只返回可编辑的显式点集（path 即使带 points 也不算）', () => {
    const points: [number, number][] = [[0, 0], [8, 0], [8, 8]];
    expect(partPointsOf(part({ type: 'shape', points }))).toBe(points);
    expect(partPointsOf(part({ type: 'shape', fill: '#fff' }))).toBeUndefined();
    expect(partPointsOf(part({ type: 'shape', path: 'M0 0 L1 1', points }))).toBeUndefined();
    expect(partPointsOf(part({ type: 'paint', strokes: [] }))).toBeUndefined();
    expect(partPointsOf(part({ type: 'text', text: 'hi', fontSize: 12 }))).toBeUndefined();
    expect(partPointsOf(part({ type: 'media', src: 'a.png' }))).toBeUndefined();
  });

  it('partTextureOf 只返回非 path 几何的静息纹理', () => {
    const texture = { src: 'a.png', rect: { x: 0, y: 0, w: 10, h: 10 } };
    expect(partTextureOf(part({ type: 'shape', texture }))).toBe(texture);
    expect(partTextureOf(part({ type: 'shape', path: 'M0 0 L1 1', texture }))).toBeUndefined();
    expect(partTextureOf(part({ type: 'paint', strokes: [] }))).toBeUndefined();
    expect(partTextureOf(part({ type: 'text', text: 'hi', fontSize: 12 }))).toBeUndefined();
  });

  it('bake 按画法平移：点集重算盒、path 平移、手绘/文字只搬盒、媒体带 anchor', () => {
    const shape = part({ type: 'shape', points: [[0, 0], [10, 0], [10, 10]] });
    const bakedShape = partKindOf(shape.paint).bake(shape, 5, -2);
    expect(bakedShape.paint).toMatchObject({ type: 'shape', points: [[5, -2], [15, -2], [15, 8]] });
    expect(bakedShape.box).toEqual({ x: 5, y: -2, w: 10, h: 10 });

    const pathPart = part({ type: 'shape', path: 'M0 0 L10 0' });
    const bakedPath = partKindOf(pathPart.paint).bake(pathPart, 5, -2);
    expect(bakedPath.paint).toMatchObject({ type: 'shape', path: 'M 5 -2 L 15 -2' });
    expect(bakedPath.box).toEqual({ x: 5, y: -2, w: 10, h: 10 });

    for (const paint of [{ type: 'paint' as const, strokes: [] }, { type: 'text' as const, text: 'hi', fontSize: 12 }]) {
      const target = part(paint);
      expect(partKindOf(target.paint).bake(target, 3, 4).box).toEqual({ x: 3, y: 4, w: 10, h: 10 });
    }
    const media = part({ type: 'media', src: 'a.png', anchor: [1, 2] });
    const bakedMedia = partKindOf(media.paint).bake(media, 5, 2);
    expect(bakedMedia.box).toEqual({ x: 5, y: 2, w: 10, h: 10 });
    expect(bakedMedia.paint).toMatchObject({ type: 'media', anchor: [6, 4] });
  });
});