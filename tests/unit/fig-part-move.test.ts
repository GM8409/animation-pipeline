import { describe, expect, it } from 'vitest';
import { isLayerEdit, layerEditOf, layersOf } from '../../runtime/interpreters/layers.ts';
import type { Prototype } from '../../contract/schema/prototype.ts';

type FigProto = Extract<Prototype, { engine: 'fig' }>;

const base = {
  engine: 'fig',
  kind: 'move',
  unit: 1,
  bones: [],
  layers: [
    { id: 'lo', name: '底' },
    { id: 'hi', name: '顶', groups: [{ id: 'g1', name: '组合 1', shapeIds: ['b', 'c'] }] },
    { id: 'top', name: '更上' },
  ],
  parts: [
    { id: 'a', layer: 'lo', box: { x: 0, y: 0, w: 10, h: 10 }, paint: { type: 'shape' } },
    { id: 'x', layer: 'lo', box: { x: 0, y: 0, w: 10, h: 10 }, paint: { type: 'shape' } },
    { id: 'b', layer: 'hi', box: { x: 0, y: 0, w: 10, h: 10 }, paint: { type: 'shape' } },
    { id: 'c', layer: 'hi', box: { x: 0, y: 0, w: 10, h: 10 }, paint: { type: 'shape' } },
  ],
} as unknown as FigProto;

const order = (proto: FigProto, layer: string): string[] => proto.parts.filter((part) => (part.layer ?? 'lo') === layer).map((part) => part.id);
const layerOf = (proto: FigProto, id: string): string | undefined => proto.parts.find((part) => part.id === id)?.layer;

describe('实例行拖动（M3-05）', () => {
  it('同层换序：`at` 是去掉自己之后的下标，0 = 最底', () => {
    const up = layerEditOf(base, { k: 'partMove', part: 'a', layer: 'lo', at: 1 });
    expect(order(up.proto, 'lo')).toEqual(['x', 'a']);
    expect(up.layer).toBe('lo');
    const down = layerEditOf(base, { k: 'partMove', part: 'x', layer: 'lo', at: 0 });
    expect(order(down.proto, 'lo')).toEqual(['x', 'a']);
  });

  it('越界 `at` 夹取到目标层两端（不抛、不排出空洞）', () => {
    expect(order(layerEditOf(base, { k: 'partMove', part: 'a', layer: 'lo', at: 99 }).proto, 'lo')).toEqual(['x', 'a']);
    expect(order(layerEditOf(base, { k: 'partMove', part: 'x', layer: 'lo', at: -5 }).proto, 'lo')).toEqual(['x', 'a']);
  });

  it('跨层搬件：层跟着改，排到目标层指定下标', () => {
    const out = layerEditOf(base, { k: 'partMove', part: 'a', layer: 'hi', at: 1 });
    expect(layerOf(out.proto, 'a')).toBe('hi');
    expect(order(out.proto, 'hi')).toEqual(['b', 'a', 'c']);
    expect(order(out.proto, 'lo')).toEqual(['x']);
    expect(out.layer).toBe('hi');
  });

  it('跨层搬走组合成员：源层组合被摘掉（剩 <2 自动解组）', () => {
    const out = layerEditOf(base, { k: 'partMove', part: 'b', layer: 'lo', at: 2 });
    expect(order(out.proto, 'lo')).toEqual(['a', 'x', 'b']);
    expect(layersOf(out.proto).find((layer) => layer.id === 'hi')!.groups ?? []).toEqual([]);
    expect(layersOf(out.proto).find((layer) => layer.id === 'lo')!.groups ?? []).toEqual([]);
  });

  it('搬进空层：目标层只有它一件', () => {
    const out = layerEditOf(base, { k: 'partMove', part: 'x', layer: 'top', at: 0 });
    expect(order(out.proto, 'top')).toEqual(['x']);
    expect(layerOf(out.proto, 'x')).toBe('top');
  });

  it('源层 / 目标层锁定都拒绝，并说清是哪一层', () => {
    const lockedLo = { ...base, layers: [{ id: 'lo', name: '底', locked: true }, { id: 'hi', name: '顶' }, { id: 'top', name: '更上' }] } as unknown as FigProto;
    expect(() => layerEditOf(lockedLo, { k: 'partMove', part: 'a', layer: 'hi', at: 0 })).toThrow(/源图层「底」已锁定/);
    const lockedHi = { ...base, layers: [{ id: 'lo', name: '底' }, { id: 'hi', name: '顶', locked: true }, { id: 'top', name: '更上' }] } as unknown as FigProto;
    expect(() => layerEditOf(lockedHi, { k: 'partMove', part: 'a', layer: 'hi', at: 0 })).toThrow(/目标图层「顶」已锁定/);
  });

  it('没有这一件 / 没有这一层：报错，不造空改动', () => {
    expect(() => layerEditOf(base, { k: 'partMove', part: 'nope', layer: 'hi', at: 0 })).toThrow(/没有部件/);
    expect(() => layerEditOf(base, { k: 'partMove', part: 'a', layer: 'nope', at: 0 })).toThrow(/没有图层/);
  });

  it('进 `isLayerEdit` 分派，且拓扑编辑（需重算）', () => {
    expect(isLayerEdit({ k: 'partMove' })).toBe(true);
  });
});
