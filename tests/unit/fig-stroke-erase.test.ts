import { describe, expect, it } from 'vitest';
import { PrototypeSchema } from '../../contract/schema/index';
import type { FigProto } from '../../contract/schema/fig.ts';
import { paintFramePart } from '../../runtime/interpreters/fig-paint.ts';
import { editPartOf } from '../../runtime/interpreters/fig-part.ts';
import { beginFineCut, eraseWholeOps, extendCut } from '../../runtime/interpreters/fig-stroke-erase.ts';
import { strokeNear } from '../../runtime/interpreters/fig-stroke-hit.ts';
import { appendStrokes, makeStrokePart, strokesOfPart } from '../../runtime/interpreters/fig-strokes.ts';
import type { Stroke } from '../../runtime/interpreters/fig-strokes.ts';
import type { Raster } from '../../contract/types.ts';

const stroke = (points: readonly (readonly [number, number])[], width = 4): Stroke => ({
  color: '#000',
  width,
  points: points.map(([x, y]) => [x, y] as [number, number]),
});

const mask = (points: readonly (readonly [number, number])[], width = 12): Stroke => ({
  color: '#000000',
  width,
  erase: true,
  points: points.map(([x, y]) => [x, y] as [number, number]),
});

const proto = (): FigProto => ({
  kind: 'erase-test',
  engine: 'fig',
  unit: 1,
  layers: [{ id: 'layer1' }],
  bones: [],
  parts: [
    makeStrokePart('ink', [stroke([[10, 10], [90, 10]], 10)], { layer: 'layer1' }),
    {
      id: 'geo',
      box: { x: 0, y: 0, w: 20, h: 20 },
      layer: 'layer1',
      paint: { type: 'shape', points: [[0, 0], [20, 0], [20, 20]], faces: [{ loop: [0, 1, 2] }], strokes: [stroke([[0, 0], [20, 20]])] },
    },
  ],
});

describe('手绘命中', () => {
  it('整笔命中按半径 + 最大半线宽算，离得远不命中', () => {
    const s = stroke([[0, 0], [10, 0]], 4);
    expect(strokeNear(s, [5, 3], 1)).toBe(true);
    expect(strokeNear(s, [5, 3.1], 1)).toBe(false);
    expect(strokeNear(s, [5, 1.99], 0)).toBe(true);
    expect(strokeNear(s, [5, 2.1], 0)).toBe(false);
    expect(strokeNear(s, [5, 3], 0, 3)).toBe(true);
    expect(strokeNear(s, [5, 100], 5)).toBe(false);
  });
});

describe('橡皮纯操作', () => {
  it('整笔档只删命中的颜料笔；前序颜料删掉后的死掩码一并清掉，没碰到返回原引用', () => {
    const a = stroke([[0, 0], [10, 0]]);
    const b = stroke([[0, 20], [10, 20]]);
    const m = mask([[0, 0], [0, 20]]);
    const ops = [a, m, b];
    const out = eraseWholeOps(ops, [5, 0], 1);
    expect(out.changed).toBe(true);
    expect(out.ops).toEqual([b]);
    expect(ops).toHaveLength(3);
    const keepMask = eraseWholeOps(ops, [5, 20], 1);
    expect(keepMask.changed).toBe(true);
    expect(keepMask.ops).toEqual([a, m]);
    const miss = eraseWholeOps(ops, [5, 100], 1);
    expect(miss.changed).toBe(false);
    expect(miss.ops).toBe(ops);
  });

  it('精细档起笔造圆头掩码；首次真正移动会替换重合起点，之后按步长去重', () => {
    const ops = [stroke([[0, 0], [20, 0]], 10)];
    expect(beginFineCut([mask([[0, 0], [10, 0]])], [5, 0], 3)).toBeNull();
    expect(beginFineCut(ops, [5, 30], 3)).toBeNull();
    const cut = beginFineCut(ops, [5, 0], 3)!;
    expect(cut.erase).toBe(true);
    expect(cut.width).toBe(6);
    expect(cut.points).toEqual([[5, 0], [5, 0]]);
    expect(extendCut(cut, [5.5, 0], 1)).toBe(cut);
    const next = extendCut(cut, [7, 0], 1);
    expect(next.points).toEqual([[5, 0], [7, 0]]);
    const more = extendCut(next, [9, 0], 1);
    expect(more.points).toEqual([[5, 0], [7, 0], [9, 0]]);
  });
});

describe('擦除掩码进入编辑与包围盒', () => {
  it('追加油漆 / 掩码 / 油漆保持操作顺序，盒只按颜料笔算', () => {
    const part = makeStrokePart('ink', [stroke([[10, 20], [90, 20]], 10)]);
    const after = appendStrokes(part, [mask([[50, 0], [50, 40]], 20), stroke([[20, 60], [80, 60]], 8)]);
    expect(after.box).toEqual({ x: 5, y: 15, w: 90, h: 49 });
    expect(after.paint.type).toBe('paint');
    if (after.paint.type !== 'paint') return;
    expect(after.paint.strokes.map((s) => s.erase === true)).toEqual([false, true, false]);
    expect(after.paint.strokes[1]!.points[0]).toEqual([45, -15]);
  });

  it('只有擦除掩码的笔迹不能造块', () => {
    expect(() => makeStrokePart('ink', [mask([[0, 0], [1, 1]])])).toThrow(/至少要有一笔/);
  });

  it('strokesOfPart 统一读取口径：paint 补回盒原点，shape 原样返回', () => {
    const ink = makeStrokePart('ink', [stroke([[10, 20], [90, 20]], 10)]);
    expect(strokesOfPart(ink)[0]!.points[0]).toEqual([10, 20]);
    const geo = proto().parts.find((part) => part.id === 'geo')!;
    expect(strokesOfPart(geo)[0]!.points[0]).toEqual([0, 0]);
  });

  it('Raster 缺 isolate/cutPath 时带掩码的手绘直接报错，不静默丢挖洞', () => {
    const part = appendStrokes(makeStrokePart('ink', [stroke([[0, 0], [20, 0]], 10)]), [mask([[10, 0], [10, 0]], 6)]);
    const bare: Raster = {
      save: () => {},
      restore: () => {},
      translate: () => {},
      rotate: () => {},
      scale: () => {},
      alpha: () => {},
      rect: () => {},
      path: () => {},
      mesh: () => {},
      text: () => {},
    };
    expect(() => paintFramePart(part, bare, undefined)).toThrow(/isolate\/cutPath/);
  });

  it('strokeCutAll 追加掩码并保留原盒；结果能过 schema', () => {
    const before = makeStrokePart('ink', [stroke([[10, 10], [90, 10]], 10)], { layer: 'layer1' });
    const start = { ...proto(), parts: [before] };
    const out = editPartOf(start, { k: 'strokeCutAll', edits: [{ part: 'ink', cuts: [mask([[50, 0], [50, 40]], 20)] }] });
    const ink = out.parts[0]!;
    expect(ink.box).toEqual(before.box);
    expect(ink.paint.type).toBe('paint');
    if (ink.paint.type !== 'paint') return;
    expect(ink.paint.strokes).toHaveLength(2);
    expect(ink.paint.strokes[1]!.erase).toBe(true);
    expect(PrototypeSchema.safeParse(out).success).toBe(true);
  });
});

describe('整笔擦除落盘', () => {
  it('擦空的手绘实例被删块，只剩掩码也算擦空', () => {
    const out = editPartOf(proto(), { k: 'strokeErase', part: 'ink', strokes: [] });
    expect(out.parts.map((part) => part.id)).toEqual(['geo']);
    const onlyMasks = editPartOf(proto(), { k: 'strokeErase', part: 'ink', strokes: [mask([[0, 0], [1, 1]])] });
    expect(onlyMasks.parts.map((part) => part.id)).toEqual(['geo']);
  });

  it('几何实例擦空只丢 strokes 字段，块与几何都在', () => {
    const out = editPartOf(proto(), { k: 'strokeErase', part: 'geo', strokes: [] });
    const geo = out.parts.find((part) => part.id === 'geo')!;
    expect(geo.paint.type).toBe('shape');
    expect(geo.paint.type === 'shape' ? geo.paint.strokes : 'x').toBeUndefined();
  });

  it('手绘实例擦剩一段：盒按剩余笔迹重算', () => {
    const out = editPartOf(proto(), { k: 'strokeErase', part: 'ink', strokes: [stroke([[10, 5], [30, 5]])] });
    const ink = out.parts.find((part) => part.id === 'ink')!;
    expect(ink.box.x).toBe(8);
    expect(ink.box.w).toBe(24);
  });
});