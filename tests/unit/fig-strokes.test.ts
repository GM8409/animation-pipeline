// M2-01 · 手绘实例：笔迹包围盒 / 造实例 / 渲染（draw 的 `kind:'paint'`）。
import { describe, expect, it } from 'vitest';
import type { Raster } from '../../contract/types';
import { world } from '../../contract/types';
import { PrototypeSchema } from '../../contract/schema/index';
import { appendStrokes, strokeBoxOf, makeStrokePart, shiftStrokes } from '../../runtime/interpreters/fig-strokes';
import { drawFig } from '../../runtime/interpreters/fig';

type FigProto = Extract<ReturnType<typeof PrototypeSchema.parse>, { engine: 'fig' }>;

const protoOf = (painting: ReturnType<typeof makeStrokePart>): FigProto =>
  ({
    kind: 'card',
    engine: 'fig',
    bones: [],
    layers: [{ id: 'layer1', name: '图层 1' }],
    parts: [{ ...painting, layer: 'layer1' }],
  }) as FigProto;

/** 只记录 path 调用的假栅格：手绘的口径就是"每笔一条 path、一次描边"。 */
const recorder = () => {
  const paths: { d: string; paint: { stroke?: string; lineWidth?: number } }[] = [];
  const raster: Raster = {
    save: () => undefined,
    restore: () => undefined,
    translate: () => undefined,
    rotate: () => undefined,
    scale: () => undefined,
    alpha: () => undefined,
    mesh: () => undefined,
    path: (d: string, paint: { stroke?: string; lineWidth?: number }) => { paths.push({ d, paint }); },
    text: () => undefined,
    measureText: () => 0,
  } as unknown as Raster;
  return { raster, paths };
};

const stroke = (points: [number, number][], extra: Record<string, unknown> = {}): { color: string; width: number; alpha?: number; points: [number, number][] } =>
  ({ color: '#e11', width: 4, ...extra, points });

describe('手绘实例 · 几何', () => {
  it('包围盒把半个线宽算进出血，空笔迹退回 1×1', () => {
    expect(strokeBoxOf([stroke([[0, 0], [10, 20]])])).toEqual({ x: -2, y: -2, w: 14, h: 24 });
    expect(strokeBoxOf([])).toEqual({ x: 0, y: 0, w: 1, h: 1 });
  });

  it('造部件时笔迹整体挪到盒原点，盒就是笔迹包围盒（含出血）', () => {
    const part = makeStrokePart('ink', [stroke([[10, 10], [20, 10]])], { name: '手绘 1', layer: 'layer1' });
    expect(part.paint.type).toBe('paint');
    expect(part.box).toEqual({ x: 8, y: 8, w: 14, h: 4 });
    if (part.paint.type !== 'paint') throw new Error('不是手绘');
    expect(part.paint.strokes[0]?.points).toEqual([[2, 2], [12, 2]]);
    expect(part.name).toBe('手绘 1');
  });

  it('整体平移只改点，不动笔宽 / 颜色', () => {
    const moved = shiftStrokes([stroke([[0, 0], [1, 1]])], 5, -3);
    expect(moved[0]?.points).toEqual([[5, -3], [6, -2]]);
    expect(moved[0]?.width).toBe(4);
  });

  it('造空笔迹抛错（schema 也要求至少一笔）', () => {
    expect(() => makeStrokePart('ink', [])).toThrow(/至少/);
  });

  it('手绘实例追加：旧笔迹补回原型坐标再合并，盒按合并结果重算', () => {
    const base = makeStrokePart('ink', [stroke([[0, 0], [10, 0]])]);
    expect(base.box).toEqual({ x: -2, y: -2, w: 14, h: 4 });
    const next = appendStrokes(base, [stroke([[0, 0], [0, 30]], { width: 2 })]);
    if (next.paint.type !== 'paint') throw new Error('不是手绘');
    expect(next.paint.strokes).toHaveLength(2);
    // 合并后的包围盒：x -2..12、y -2..31（旧笔宽 4 出血 + 新笔宽 2 出血）
    expect(next.box).toEqual({ x: -2, y: -2, w: 14, h: 33 });
    expect(next.paint.strokes[1]?.points).toEqual([[2, 2], [2, 32]]);
  });

  it('几何实例追加：笔迹挂 paint.strokes，几何盒不动', () => {
    const geo = {
      id: 'geo',
      box: { x: 0, y: 0, w: 10, h: 10 },
      paint: { type: 'shape' as const, points: [[0, 0], [10, 0], [10, 10]] as const },
    } satisfies Parameters<typeof appendStrokes>[0];
    const next = appendStrokes(geo, [stroke([[1, 1], [5, 5]])]);
    if (next.paint.type !== 'shape') throw new Error('不是几何');
    expect(next.box).toEqual({ x: 0, y: 0, w: 10, h: 10 });
    expect(next.paint.strokes?.length).toBe(1);
    expect(appendStrokes(next, []).paint).toBe(next.paint);
  });
});

describe('手绘实例 · 渲染', () => {
  it('每笔画一条折线 path：颜色 / 线宽跟着笔走，点与面一条都没有', () => {
    const part = makeStrokePart('ink', [stroke([[0, 0], [10, 0], [10, 10]], { color: '#0a0', width: 3 }), stroke([[0, 20], [5, 25]])]);
    const { raster, paths } = recorder();
    drawFig(protoOf(part), {}, raster, world(0, 0));
    const painted = paths.filter((item) => item.paint.stroke !== undefined);
    expect(painted).toHaveLength(2);
    expect(painted[0]?.paint).toEqual({ stroke: '#0a0', lineWidth: 3 });
    // 折线的走向写进 path：首点 M、其余点 L，点序不变。
    expect(painted[0]?.d).toContain('M ');
    expect((painted[0]?.d.match(/L /g) ?? []).length).toBe(2);
    expect(painted[1]?.paint).toEqual({ stroke: '#e11', lineWidth: 4 });
    expect((painted[1]?.d.match(/L /g) ?? []).length).toBe(1);
  });

  it('一笔只来一次 path 描边：3 个点的笔不是按段拆成多次 stroke', () => {
    const part = makeStrokePart('ink', [stroke([[0, 0], [10, 0], [10, 10]], { color: '#0a0', width: 3 })]);
    const { raster, paths } = recorder();
    drawFig(protoOf(part), {}, raster, world(0, 0));
    const painted = paths.filter((item) => item.paint.stroke !== undefined);
    expect(painted).toHaveLength(1);
    expect(painted[0]?.paint).toEqual({ stroke: '#0a0', lineWidth: 3 });
  });

  it('浓度 1 不额外设 alpha，<1 时会设一次（逐笔还原）', () => {
    const part = makeStrokePart('ink', [stroke([[0, 0], [6, 0]], { alpha: 0.5 })]);
    const calls: number[] = [];
    const { raster, paths } = recorder();
    const base = raster.alpha.bind(raster);
    raster.alpha = (value: number) => { calls.push(value); base(value); };
    drawFig(protoOf(part), {}, raster, world(0, 0));
    expect(paths.length).toBeGreaterThan(0);
    expect(calls).toEqual([0.5]);
  });
});
