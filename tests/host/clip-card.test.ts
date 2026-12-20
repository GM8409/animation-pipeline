// 剪辑区固有卡片：连续填充不透明度 / 旧透明兼容 / 虚线边线的绘制参数与 Raster 虚线节距。
import { afterEach, describe, expect, it } from 'vitest';
import type { CoreCard } from '../../contract/schema/clip-core.ts';
import type { Raster } from '../../contract/types.ts';
import { cardDashOf, cardFillOf, cardFillOpacity, cardFillTransparent } from '../../runtime/core-card.ts';
import { drawCard } from '../../host/clip/clip-draw.ts';
import { contextRaster } from '../../host/components/canvas/raster2d.ts';

const cardOf = (overrides: Partial<CoreCard> = {}): CoreCard => ({
  width: 300,
  height: 180,
  radius: 16,
  fill: '#24364c',
  borderWidth: 3,
  borderColor: '#5c84a9',
  ...overrides,
});

interface PathCall {
  readonly d: string;
  readonly paint: Parameters<Raster['path']>[1];
}

function pathRecorder(): { raster: Raster; calls: PathCall[] } {
  const calls: PathCall[] = [];
  const raster: Raster = {
    save: () => {},
    restore: () => {},
    translate: () => {},
    rotate: () => {},
    scale: () => {},
    alpha: () => {},
    rect: () => {},
    path: (d, paint) => calls.push({ d, paint }),
    text: () => {},
    mesh: () => {},
  };
  return { raster, calls };
}

describe('卡片填充不透明度与虚线边线 · 属性 helper', () => {
  it('fillOpacity 连续生效；旧 fillTransparent / 旧式 transparent / none 都折算为 0；普通颜色不透明', () => {
    expect(cardFillOpacity(cardOf())).toBe(1);
    expect(cardFillOpacity(cardOf({ fillOpacity: 0.35 }))).toBe(0.35);
    expect(cardFillOpacity(cardOf({ fillOpacity: 0, fillTransparent: false }))).toBe(0);
    expect(cardFillOpacity(cardOf({ fillTransparent: true }))).toBe(0);
    expect(cardFillOpacity(cardOf({ fill: 'transparent' }))).toBe(0);
    expect(cardFillOpacity(cardOf({ fill: 'none' }))).toBe(0);
    expect(cardFillTransparent(cardOf({ fillOpacity: 0 }))).toBe(true);
    expect(cardFillTransparent(cardOf({ fillOpacity: 0.35 }))).toBe(false);
    expect(cardFillTransparent(cardOf({ fillTransparent: true }))).toBe(true);
    expect(cardFillTransparent(cardOf())).toBe(false);
    expect(cardFillOf(cardOf({ fillOpacity: 0 }))).toBeUndefined();
    expect(cardFillOf(cardOf({ fillTransparent: true }))).toBeUndefined();
    expect(cardFillOf(cardOf())).toBe('#24364c');
  });

  it('半透明填充叠成 rgba，原色自带 alpha 也相乘；完全不透明保留原色字符串', () => {
    expect(cardFillOf(cardOf({ fillOpacity: 0.5 }))).toBe('rgba(36, 54, 76, 0.5)');
    expect(cardFillOf(cardOf({ fillOpacity: 0.5, fill: 'rgba(36, 54, 76, 0.4)' }))).toBe('rgba(36, 54, 76, 0.2)');
    expect(cardFillOf(cardOf({ fillOpacity: 1, fill: '#abcdef' }))).toBe('#abcdef');
  });

  it('虚线节距随描边宽换算：3px → [12, 9]；实线 / 零描边没有 dash', () => {
    expect(cardDashOf(cardOf({ borderStyle: 'dashed' }))).toEqual([12, 9]);
    expect(cardDashOf(cardOf({ borderStyle: 'dashed', borderWidth: 1 }))).toEqual([6, 5]);
    expect(cardDashOf(cardOf({ borderStyle: 'solid' }))).toBeUndefined();
    expect(cardDashOf(cardOf({ borderStyle: 'dashed', borderWidth: 0 }))).toBeUndefined();
  });
});

describe('drawCard · 连续填充不透明度 / 虚线边线', () => {
  const state = { base: { x: 0, y: 0, rot: 0, scale: 1 }, alpha: 1 };
  const view = { scale: 1, ox: 0, oy: 0 };

  it('普通实线卡片：填充 + 实线描边，不带 dash', () => {
    const { raster, calls } = pathRecorder();
    drawCard(raster, cardOf(), state, view, 0, 0);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.paint.fill).toBe('#24364c');
    expect(calls[0]?.paint.stroke).toBe('#5c84a9');
    expect(calls[0]?.paint.lineWidth).toBe(3);
    expect(calls[0]?.paint.dash).toBeUndefined();
  });

  it('半透明填充：fill 用 rgba，描边颜色与宽度不受填充透明度影响', () => {
    const { raster, calls } = pathRecorder();
    drawCard(raster, cardOf({ fillOpacity: 0.5 }), state, view, 0, 0);
    expect(calls[0]?.paint.fill).toBe('rgba(36, 54, 76, 0.5)');
    expect(calls[0]?.paint.stroke).toBe('#5c84a9');
    expect(calls[0]?.paint.lineWidth).toBe(3);
  });

  it('透明填充 + 虚线：不传 fill，描边带 dash 节距', () => {
    const { raster, calls } = pathRecorder();
    drawCard(raster, cardOf({ fillOpacity: 0, borderStyle: 'dashed' }), state, view, 0, 0);
    expect(calls[0]?.paint.fill).toBeUndefined();
    expect(calls[0]?.paint.stroke).toBe('#5c84a9');
    expect(calls[0]?.paint.dash).toEqual([12, 9]);
    // path 仍走整个圆角矩形（重点框的包围盒不变）
    expect(calls[0]?.d.startsWith('M')).toBe(true);
  });

  it('旧 fillTransparent 字段等同 fillOpacity=0；旧式 fill: transparent 跳过填充；零描边时不产生空描边', () => {
    const legacy = pathRecorder();
    drawCard(legacy.raster, cardOf({ fillTransparent: true, borderStyle: 'dashed' }), state, view, 0, 0);
    expect(legacy.calls[0]?.paint.fill).toBeUndefined();
    const oldNone = pathRecorder();
    drawCard(oldNone.raster, cardOf({ fill: 'transparent', borderWidth: 0 }), state, view, 0, 0);
    expect(oldNone.calls[0]?.paint).toEqual({});
  });
});

describe('contextRaster.path · 虚线节距', () => {
  const previousPath2d = (globalThis as { Path2D?: unknown }).Path2D;

  afterEach(() => {
    (globalThis as { Path2D?: unknown }).Path2D = previousPath2d;
  });

  it('dash 给定：描边前 setLineDash(节距)、平口收尾；描完清空虚线', () => {
    (globalThis as { Path2D?: unknown }).Path2D = class FakePath2D {
      constructor(readonly d: string) {}
    };
    const dashes: number[][] = [];
    const calls: string[] = [];
    const ctx = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      lineJoin: '',
      lineCap: '',
      setLineDash: (value: number[]) => {
        dashes.push([...value]);
        calls.push(`dash:${value.join(',')}`);
      },
      stroke: () => calls.push('stroke'),
      fill: () => calls.push('fill'),
    };
    const raster = contextRaster(ctx as unknown as CanvasRenderingContext2D);
    raster.path('M0 0 H10 V10 Z', { stroke: '#fff', lineWidth: 2, dash: [8, 6] });
    expect(calls).toEqual(['dash:8,6', 'stroke', 'dash:']);
    expect(dashes).toEqual([[8, 6], []]);
    expect(ctx.lineCap).toBe('butt');
  });
});