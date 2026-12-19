import { describe, expect, it } from 'vitest';
import type { Raster, TexturePaintSpec } from '../../contract/types';
import { world } from '../../contract/types';
import type { FigProto } from '../../contract/schema/fig';
import { PrototypeSchema } from '../../contract/schema/index';
import { drawFig } from '../../runtime/interpreters/fig';
import { editPartOf } from '../../runtime/interpreters/fig-part';
import { reboxPart } from '../../runtime/interpreters/fig-part-box';
import { remapTextureRect, textureSpecOf, triangulateFaces } from '../../runtime/interpreters/fig-texture';

const areaOfTri = (pts: readonly (readonly [number, number])[], t: readonly [number, number, number]): number => {
  const a = pts[t[0]]!; const b = pts[t[1]]!; const c = pts[t[2]]!;
  return Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
};

const square = (): [number, number][] => [[0, 0], [20, 0], [20, 10], [0, 10]];

const texturedProto = (opts: { skinned: boolean }): FigProto => ({
  kind: 'tex',
  engine: 'fig',
  layers: [{ id: 'layer1' }],
  bones: [{ id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 100 }],
  parts: [{
    id: 'p1',
    ...(opts.skinned ? { bone: 'root', wts: [[{ bone: 'root', w: 1 }], [{ bone: 'root', w: 1 }], [{ bone: 'root', w: 1 }], [{ bone: 'root', w: 1 }]] } : {}),
    box: { x: 0, y: 0, w: 100, h: 40 },
    paint: {
      type: 'shape',
      points: [[0, 0], [100, 0], [100, 40], [0, 40]],
      faces: [{ loop: [0, 1, 2, 3] }],
      fill: '#fff',
      texture: { src: 'media/tex/a.png', rect: { x: 0, y: 0, w: 100, h: 40 } },
      strokes: [{ color: '#f00', width: 4, points: [[10, 10], [120, 10]] }],
    },
  }],
});

function textureRecorder(): { raster: Raster; calls: { rest: readonly (readonly [number, number])[]; dest: readonly (readonly [number, number])[]; tris: readonly (readonly [number, number, number])[]; spec: TexturePaintSpec }[]; ops: string[] } {
  const calls: { rest: readonly (readonly [number, number])[]; dest: readonly (readonly [number, number])[]; tris: readonly (readonly [number, number, number])[]; spec: TexturePaintSpec }[] = [];
  const ops: string[] = [];
  const raster: Raster = {
    save: () => {},
    restore: () => {},
    translate: () => {},
    rotate: () => {},
    scale: () => {},
    alpha: () => {},
    rect: () => {},
    path: () => { ops.push('path'); },
    mesh: () => { ops.push('mesh'); },
    text: () => {},
    texturedMesh: (rest, dest, tris, spec) => { calls.push({ rest, dest, tris, spec }); ops.push('texturedMesh'); },
  };
  return { raster, calls, ops };
}

describe('fig 静息纹理三角化', () => {
  it('矩形面 → 2 个三角形，总面积等于矩形面积', () => {
    const pts = square();
    const tris = triangulateFaces(pts, [{ loop: [0, 1, 2, 3] }]);
    expect(tris).toHaveLength(2);
    expect(tris.reduce((sum, t) => sum + areaOfTri(pts, t), 0)).toBeCloseTo(200, 6);
  });

  it('凹多边形（L 形）耳切后面积仍等于原面积', () => {
    const pts: [number, number][] = [[0, 0], [20, 0], [20, 10], [10, 10], [10, 20], [0, 20]];
    const tris = triangulateFaces(pts, [{ loop: pts.map((_, i) => i) }]);
    expect(tris).toHaveLength(4);
    expect(tris.reduce((sum, t) => sum + areaOfTri(pts, t), 0)).toBeCloseTo(300, 6);
  });

  it('带洞面桥接后洞被排除在三角网之外', () => {
    const pts: [number, number][] = [
      [0, 0], [20, 0], [20, 20], [0, 20],
      [8, 8], [12, 8], [12, 12], [8, 12],
    ];
    const tris = triangulateFaces(pts, [{ loop: [0, 1, 2, 3], holes: [[4, 5, 6, 7]] }]);
    const area = tris.reduce((sum, t) => sum + areaOfTri(pts, t), 0);
    expect(area).toBeCloseTo(400 - 16, 4);
  });
});

describe('fig 静息纹理规格与变换', () => {
  it('tex + strokes 的包围盒同时盖住贴图矩形与笔迹（含笔宽）', () => {
    const proto = texturedProto({ skinned: false });
    const spec = textureSpecOf(proto.parts[0]!);
    expect(spec).not.toBeNull();
    expect(spec!.src).toBe('media/tex/a.png');
    expect(spec!.rect).toEqual({ x: 0, y: 0, w: 100, h: 40 });
    expect(spec!.strokes).toHaveLength(1);
    expect(spec!.bounds.x).toBeLessThanOrEqual(0);
    expect(spec!.bounds.x + spec!.bounds.w).toBeGreaterThanOrEqual(122);
    // 抗锯齿边只是相对包围盒的极小余量，不再写死 1 个本地单位把贴图分辨率摊薄。
    expect(spec!.bounds.w).toBeLessThan(123.5);
  });

  it('style 编辑能设置 / 清除 texture；改盒与旋转都重映射贴图矩形', () => {
    const base = texturedProto({ skinned: false });
    base.parts[0] = { ...base.parts[0]!, paint: { type: 'shape', points: [[0, 0], [100, 0], [100, 40], [0, 40]], faces: [{ loop: [0, 1, 2, 3] }] } };
    const tex = { src: 'media/tex/a.png', rect: { x: 0, y: 0, w: 100, h: 40 } };
    const set = editPartOf(base, { k: 'style', part: 'p1', texture: tex });
    expect(set.parts[0]!.paint.type === 'shape' && set.parts[0]!.paint.texture).toEqual(tex);
    const cleared = editPartOf(set, { k: 'style', part: 'p1', texture: null });
    expect(cleared.parts[0]!.paint.type === 'shape' && cleared.parts[0]!.paint.texture).toBeUndefined();
    const reboxed = reboxPart({ ...set.parts[0]!, box: { x: 0, y: 0, w: 100, h: 40 } }, { x: 10, y: 20, w: 200, h: 80 });
    expect(reboxed.paint.type === 'shape' && reboxed.paint.texture?.rect).toEqual({ x: 10, y: 20, w: 200, h: 80 });
    expect(remapTextureRect({ src: 'media/tex/a.png', rect: { x: 0, y: 0, w: 10, h: 10 } }, { x: 0, y: 0, w: 10, h: 10 }, { x: 5, y: 5, w: 20, h: 20 })?.rect)
      .toEqual({ x: 5, y: 5, w: 20, h: 20 });
  });

  it('schema 接受静息纹理、拒绝 path + texture', () => {
    const parsed = PrototypeSchema.parse(texturedProto({ skinned: false }));
    expect(parsed.engine).toBe('fig');
    const bad = texturedProto({ skinned: false });
    bad.parts[0] = { ...bad.parts[0]!, paint: { type: 'shape', path: 'M0 0 L10 0 L10 10 Z', texture: { src: 'media/tex/a.png', rect: { x: 0, y: 0, w: 10, h: 10 } } } };
    expect(() => PrototypeSchema.parse(bad)).toThrow();
  });
});

describe('drawFig 静息纹理随蒙皮变形', () => {
  it('蒙皮几何：restPoints 是静息局部点，destPoints 吃骨姿态，手绘与位图一起交给 texturedMesh', () => {
    const proto = texturedProto({ skinned: true });
    const { raster, calls, ops } = textureRecorder();
    drawFig(proto, { root: 30 }, raster, world(0, 0));
    expect(calls).toHaveLength(1);
    const call = calls[0]!;
    expect(call.rest).toHaveLength(4);
    expect(call.tris).toHaveLength(2);
    expect(call.rest[1]).toEqual([100, 0]);
    expect(call.dest[1]![0]).toBeCloseTo(86.6025, 3);
    expect(call.dest[1]![1]).toBeCloseTo(50, 3);
    expect(call.spec.src).toBe('media/tex/a.png');
    expect(call.spec.rect).toEqual({ x: 0, y: 0, w: 100, h: 40 });
    expect(call.spec.strokes).toHaveLength(1);
    // 蒙皮分支不再把笔迹单独按矢量 path 画一遍
    expect(ops).not.toContain('path');
  });

  it('非蒙皮几何：位图纹理原样映射（rest == dest），手绘仍走矢量笔迹', () => {
    const proto = texturedProto({ skinned: false });
    const { raster, calls, ops } = textureRecorder();
    drawFig(proto, {}, raster, world(0, 0));
    expect(calls).toHaveLength(1);
    expect(calls[0]!.rest).toEqual(calls[0]!.dest);
    expect(calls[0]!.spec.src).toBe('media/tex/a.png');
    expect(calls[0]!.spec.strokes).toBeUndefined();
    expect(ops).toContain('path');
  });
});