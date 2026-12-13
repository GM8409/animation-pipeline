import { describe, expect, it } from 'vitest';
import type { Raster } from '../../contract/types';
import { world } from '../../contract/types';
import type { FigProto } from '../../contract/schema/fig.ts';
import { PALETTE, colorOf, paintedProto, paletteOf } from '../../runtime/interpreters/fig-palette.ts';
import { drawFig } from '../../runtime/interpreters/fig.ts';

const base = {
  kind: 'pal',
  engine: 'fig',
  layers: [{ id: 'layer1', name: '图层 1' }],
  bones: [],
  parts: [
    { id: 'b', box: { x: 0, y: 0, w: 10, h: 10 }, paint: { type: 'shape', fill: 'blue', stroke: 'ink' } },
    { id: 's', box: { x: 0, y: 0, w: 10, h: 10 }, paint: { type: 'paint', strokes: [{ color: 'ink', width: 2, points: [[0, 0], [4, 4]] }] } },
  ],
} as unknown as FigProto;

/** 只记录颜色参数：色板要证明的是"画出去的是哪个色值"。 */
function colorRecorder(): { raster: Raster; colors: string[] } {
  const colors: string[] = [];
  const noop = (): void => {};
  const raster: Raster = {
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    alpha: noop,
    rect: (_x, _y, _w, _h, color) => void colors.push(color),
    mesh: (_p, _f, _w, style) => void colors.push(style.fill ?? '·', style.stroke ?? '·'),
    path: noop,
    text: (_t, _x, _y, o) => void colors.push(o.color),
  };
  return { raster, colors };
}

describe('色板（M3-06）', () => {
  it('默认色板是 draw 那十个；工程 `palette` 覆盖同名项', () => {
    expect(Object.keys(PALETTE)).toEqual(['ink', 'line', 'skin', 'skinDk', 'white', 'blue', 'blue2', 'ice', 'navy', 'navy2']);
    const merged = paletteOf({ palette: { blue: '#0000ff' } });
    expect(merged.blue).toBe('#0000ff');
    expect(merged.ink).toBe(PALETTE.ink);
  });

  it('`colorOf`：token 换色值、非 token 原样、`undefined` 保持 `undefined`', () => {
    const pal = paletteOf({});
    expect(colorOf(pal, 'blue')).toBe('#7fb6e0');
    expect(colorOf(pal, '#123456')).toBe('#123456');
    expect(colorOf(pal, 'rgba(1,2,3,.5)')).toBe('rgba(1,2,3,.5)');
    expect(colorOf(pal, undefined)).toBeUndefined();
  });

  it('没人用 token：原对象直接返回（零拷贝是常态）', () => {
    const plain = JSON.parse(JSON.stringify(base)) as FigProto;
    for (const part of plain.parts) {
      if (part.paint.type === 'shape') part.paint.stroke = '#1c2431';
    }
    for (const part of plain.parts) {
      if (part.paint.type === 'shape') part.paint.fill = '#7aa2ff';
      if (part.paint.type === 'paint') part.paint.strokes[0]!.color = '#e8552f';
    }
    expect(paintedProto(plain)).toBe(plain);
  });

  it('填色 / 描边 / 手绘笔迹三处 token 都换掉，且按原型对象缓存', () => {
    const out = paintedProto(base);
    const shape = out.parts.find((part) => part.id === 'b')!;
    const paint = out.parts.find((part) => part.id === 's')!;
    expect(shape.paint.type === 'shape' && shape.paint.fill).toBe('#7fb6e0');
    expect(shape.paint.type === 'shape' && shape.paint.stroke).toBe('#1c2431');
    expect(paint.paint.type === 'paint' && paint.paint.strokes[0]!.color).toBe('#1c2431');
    expect(paintedProto(base)).toBe(out);
  });

  it('`drawFig` 画出去的 fill 已经是色值（画布与产物同一份颜色）', () => {
    const rec = colorRecorder();
    drawFig(base, {}, rec.raster, world(0, 0));
    expect(rec.colors[0]).toBe('#7fb6e0');
  });
});
