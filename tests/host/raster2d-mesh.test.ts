// 几何 mesh 的样式描边只沿外轮廓与洞边：多面网格的内部共享边不能描成线框
import { describe, expect, it } from 'vitest';
import { contextRaster } from '../../host/components/canvas/raster2d.ts';

interface StrokeCall {
  readonly points: readonly (readonly [number, number])[];
  readonly closed: boolean;
}

function fakeContext(): { ctx: CanvasRenderingContext2D; fills: string[]; strokes: StrokeCall[] } {
  const fills: string[] = [];
  const strokes: StrokeCall[] = [];
  let current: [number, number][] = [];
  let closed = false;
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    beginPath: () => { current = []; closed = false; },
    moveTo: (x: number, y: number) => { current.push([x, y]); },
    lineTo: (x: number, y: number) => { current.push([x, y]); },
    closePath: () => { closed = true; },
    fill: (rule?: string) => { fills.push(rule ?? ''); },
    stroke: () => { strokes.push({ points: current.map((p) => [p[0], p[1]] as const), closed }); },
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, fills, strokes };
}

function segmentsOf(strokes: readonly StrokeCall[]): string[] {
  const out: string[] = [];
  for (const call of strokes) {
    const pts = call.points;
    const count = pts.length - 1;
    for (let i = 0; i < count; i += 1) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      const ka = `${a[0]},${a[1]}`;
      const kb = `${b[0]},${b[1]}`;
      out.push(ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`);
    }
  }
  return out.sort();
}

describe('raster2d mesh 描边', () => {
  it('两个共享对角线的三角面：填充一次，样式描边只画 4 条外轮廓边', () => {
    const { ctx, fills, strokes } = fakeContext();
    const points: [number, number][] = [[0, 0], [10, 0], [10, 10], [0, 10]];
    const faces = [{ loop: [0, 1, 2] }, { loop: [0, 2, 3] }];
    contextRaster(ctx).mesh(points, faces, [], { fill: '#fff', stroke: '#123', lineWidthPx: 2 });
    expect(fills).toEqual(['evenodd']);
    expect(strokes).toHaveLength(1);
    expect(segmentsOf(strokes)).toEqual([
      '0,0|0,10',
      '0,10|10,10',
      '0,0|10,0',
      '10,0|10,10',
    ].sort());
  });

  it('带洞单面：外轮廓和洞边都描，洞内边界不漏描', () => {
    const { ctx, fills, strokes } = fakeContext();
    const points: [number, number][] = [[0, 0], [20, 0], [20, 20], [0, 20], [8, 8], [12, 8], [10, 12]];
    const faces = [{ loop: [0, 1, 2, 3], holes: [[4, 5, 6]] }];
    contextRaster(ctx).mesh(points, faces, [], { fill: '#fff', stroke: '#123', lineWidthPx: 2 });
    expect(fills).toEqual(['evenodd']);
    expect(strokes).toHaveLength(2);
    const key = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);
    expect(segmentsOf(strokes)).toContain(key('8,8', '12,8'));
    expect(segmentsOf(strokes)).toContain(key('12,8', '10,12'));
    expect(segmentsOf(strokes)).toContain(key('0,0', '20,0'));
  });
});