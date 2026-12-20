// ClipStage 单帧绘制纯函数：锁定底色/画幅/压暗/边框的绘制顺序与固定镜头取景框分支。
import { describe, expect, it } from 'vitest';
import type { Raster } from '../../contract/types.ts';
import { paintClipStage } from '../../host/clip/clip-stage-paint.ts';
import type { ClipStagePaintInput } from '../../host/clip/clip-stage-paint.ts';

interface FakeRaster {
  readonly rects: Array<[number, number, number, number, string]>;
  readonly paths: Array<{ d: string; style: Record<string, unknown> }>;
}

function fakeRaster(): { raster: Raster; log: FakeRaster } {
  const log: FakeRaster = { rects: [], paths: [] };
  const raster = {
    rect: (x: number, y: number, w: number, h: number, fill: string) => {
      log.rects.push([x, y, w, h, fill]);
    },
    path: (d: string, style: Record<string, unknown>) => {
      log.paths.push({ d, style });
    },
  } as unknown as Raster;
  return { raster, log };
}

function inputOf(over: Partial<ClipStagePaintInput> = {}): { raster: Raster; log: FakeRaster; input: ClipStagePaintInput } {
  const { raster, log } = fakeRaster();
  const input: ClipStagePaintInput = {
    raster,
    size: { w: 100, h: 100 },
    outW: 100,
    outH: 100,
    background: '#123456',
    view: { scale: 0.5, ox: 10, oy: 10 },
    fixedFrame: null,
    outputView: { scale: 0.5, ox: 10, oy: 10 },
    states: [],
    instanceById: new Map(),
    prototypes: new Map(),
    materials: new Map(),
    materialErrors: new Map(),
    selectedId: null,
    selected: undefined,
    selectedBone: null,
    geometryOf: () => null,
    cameraWorld: { cx: 0, cy: 0, zoom: 1, x: 0, y: 0, w: 100, h: 100 },
    cameraVisible: false,
    cameraSelected: false,
    ...over,
  };
  return { raster, log, input };
}

describe('paintClipStage · 舞台底色/画幅/压暗/边框', () => {
  it('普通视图：先铺舞台底色与输出画幅，再按四边压暗并描画幅框', () => {
    const { log, input } = inputOf();
    paintClipStage(input);
    // 画幅 = view 0.5 / 100x100 → 屏幕 (10,10,50,50)
    expect(log.rects).toEqual([
      [0, 0, 100, 100, '#0b0e14'],
      [10, 10, 50, 50, '#123456'],
      [0, 0, 100, 10, 'rgba(9,12,17,0.62)'],
      [0, 60, 100, 40, 'rgba(9,12,17,0.62)'],
      [0, 10, 10, 50, 'rgba(9,12,17,0.62)'],
      [60, 10, 40, 50, 'rgba(9,12,17,0.62)'],
    ]);
    expect(log.paths).toHaveLength(1);
    expect(log.paths[0]!.d).toBe('M10.00 10.00 L60.00 10.00 L60.00 60.00 L10.00 60.00 Z');
    expect(log.paths[0]!.style).toEqual({ stroke: 'rgba(96,116,140,0.85)', lineWidth: 1 });
  });

  it('镜头固定视图：用固定取景框当画幅并走固定视图压暗/边框色', () => {
    const { log, input } = inputOf({ fixedFrame: { x: 20, y: 20, w: 40, h: 40 } });
    paintClipStage(input);
    expect(log.rects).toEqual([
      [0, 0, 100, 100, '#0b0e14'],
      [20, 20, 40, 40, '#123456'],
      [0, 0, 100, 20, 'rgba(6,9,14,0.72)'],
      [0, 60, 100, 40, 'rgba(6,9,14,0.72)'],
      [0, 20, 20, 40, 'rgba(6,9,14,0.72)'],
      [60, 20, 40, 40, 'rgba(6,9,14,0.72)'],
    ]);
    expect(log.paths[0]!.style).toEqual({ stroke: 'rgba(232,242,255,0.92)', lineWidth: 1.4 });
  });

  it('无镜头且无选中：不额外画镜头框/手柄，空状态只画底色/画幅/压暗/边框', () => {
    const { log, input } = inputOf();
    paintClipStage(input);
    expect(log.paths).toHaveLength(1);
  });
});