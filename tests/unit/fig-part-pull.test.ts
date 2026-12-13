import { describe, expect, it } from 'vitest';
import { isLayerEdit, layerEditOf, layersOf } from '../../runtime/interpreters/layers.ts';
import type { Prototype } from '../../contract/schema/prototype.ts';

type FigProto = Extract<Prototype, { engine: 'fig' }>;

const base = {
  engine: 'fig',
  kind: 'pull',
  unit: 1,
  bones: [],
  layers: [
    { id: 'lo', name: '底' },
    { id: 'hi', name: '顶', groups: [{ id: 'g1', name: '组合 1', shapeIds: ['b', 'c'] }] },
  ],
  parts: [
    { id: 'a', layer: 'lo', box: { x: 0, y: 0, w: 10, h: 10 }, paint: { type: 'shape' } },
    { id: 'b', layer: 'hi', box: { x: 0, y: 0, w: 10, h: 10 }, paint: { type: 'shape' } },
    { id: 'c', layer: 'hi', box: { x: 0, y: 0, w: 10, h: 10 }, paint: { type: 'shape' } },
  ],
} as unknown as FigProto;

const layerOf = (proto: FigProto, id: string): string | undefined => proto.parts.find((part) => part.id === id)?.layer;

describe('迁入实例（M3-04）', () => {
  it('单件迁入：只改这一件的层，且排到 parts 末尾（目标层最上面）', () => {
    const out = layerEditOf(base, { k: 'partPull', part: 'a', layer: 'hi' });
    expect(layerOf(out.proto, 'a')).toBe('hi');
    expect(out.proto.parts.map((part) => part.id)).toEqual(['b', 'c', 'a']);
    expect(out.layer).toBe('hi');
  });

  it('组合按整组搬：组合记录跟着走，源层不再有它', () => {
    const out = layerEditOf(base, { k: 'partPull', part: 'b', layer: 'lo' });
    expect(layerOf(out.proto, 'b')).toBe('lo');
    expect(layerOf(out.proto, 'c')).toBe('lo');
    const lo = layersOf(out.proto).find((layer) => layer.id === 'lo')!;
    const hi = layersOf(out.proto).find((layer) => layer.id === 'hi')!;
    expect(lo.groups?.map((group) => group.id)).toEqual(['g1']);
    expect(hi.groups ?? []).toEqual([]);
  });

  it('源层 / 目标层锁定都拒绝，并说清是哪一层', () => {
    const lockedLo = { ...base, layers: [{ id: 'lo', name: '底', locked: true }, { id: 'hi', name: '顶' }] } as unknown as FigProto;
    expect(() => layerEditOf(lockedLo, { k: 'partPull', part: 'a', layer: 'hi' })).toThrow(/源图层「底」已锁定/);
    const lockedHi = { ...base, layers: [{ id: 'lo', name: '底' }, { id: 'hi', name: '顶', locked: true }] } as unknown as FigProto;
    expect(() => layerEditOf(lockedHi, { k: 'partPull', part: 'a', layer: 'hi' })).toThrow(/目标图层「顶」已锁定/);
  });

  it('同一层里迁入 = 拒绝（不造空改动）', () => {
    expect(() => layerEditOf(base, { k: 'partPull', part: 'a', layer: 'lo' })).toThrow(/已经在/);
  });

  it('进 `isLayerEdit` 分派', () => {
    expect(isLayerEdit({ k: 'partPull' })).toBe(true);
  });
});
