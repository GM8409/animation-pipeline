import { describe, expect, it } from 'vitest';
import type { FigProto, Part } from '../../contract/schema/fig';
import { PrototypeSchema } from '../../contract/schema/index';
import type { Raster, TexturePaintSpec } from '../../contract/types';
import { world } from '../../contract/types';
import { drawFig } from '../../runtime/interpreters/fig';
import { editPartOf } from '../../runtime/interpreters/fig-part';
import { canonicalShapeMesh, shapeMeshOf, shapeMeshRawOf } from '../../runtime/interpreters/fig-shape';
import { skinFramesOf, skinMeshOf } from '../../runtime/interpreters/fig-skin';
import { refineTriangulate, triangulateFacesWithInterior } from '../../runtime/interpreters/fig-triangulate';
import { triangulatePartOf } from '../../runtime/interpreters/fig-tri';
import { triangulateFaces } from '../../runtime/interpreters/fig-texture';
import { boundaryLoopsOf, boundaryVertexSetOf, meshInteriorVerticesOf } from '../../runtime/interpreters/fig-mesh';

const areaOf = (pts: readonly (readonly [number, number])[], tris: readonly (readonly [number, number, number])[]): number =>
  tris.reduce((sum, [i, j, k]) => {
    const a = pts[i]!; const b = pts[j]!; const c = pts[k]!;
    return sum + Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
  }, 0);

const signedAreaOf = (pts: readonly (readonly [number, number])[], tris: readonly (readonly [number, number, number])[]): number =>
  tris.reduce((sum, [i, j, k]) => {
    const a = pts[i]!; const b = pts[j]!; const c = pts[k]!;
    return sum + ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
  }, 0);

const trisOf = (paint: Extract<Part['paint'], { type: 'shape' }>): [number, number, number][] =>
  (paint.faces ?? []).map((face) => [face.loop[0]!, face.loop[1]!, face.loop[2]!]);

describe('三角网细化算法', () => {
  it('正方形：加内部点、面积不变、全部索引有效', () => {
    const pts: [number, number][] = [[0, 0], [20, 0], [20, 20], [0, 20]];
    const out = refineTriangulate(pts, [{ loop: [0, 1, 2, 3] }], 5);
    expect(out.interiorCount).toBeGreaterThan(0);
    expect(out.tris.length).toBeGreaterThan(2);
    expect(areaOf(out.points, out.tris)).toBeCloseTo(400, 3);
    for (const t of out.tris) for (const i of t) expect(i).toBeLessThan(out.points.length);
  });

  it('L 形凹面 + 带洞面：仍然只铺面内、面积对得上', () => {
    const L: [number, number][] = [[0, 0], [20, 0], [20, 10], [10, 10], [10, 20], [0, 20]];
    const outL = refineTriangulate(L, [{ loop: L.map((_, i) => i) }], 5);
    expect(areaOf(outL.points, outL.tris)).toBeCloseTo(300, 2);
    const holePts: [number, number][] = [
      [0, 0], [20, 0], [20, 20], [0, 20],
      [8, 8], [8, 12], [12, 12], [12, 8],
    ];
    const outH = refineTriangulate(holePts, [{ loop: [0, 1, 2, 3], holes: [[4, 5, 6, 7]] }], 4);
    expect(areaOf(outH.points, outH.tris)).toBeCloseTo(400 - 16, 2);
    expect(outH.tris.every((t) => t.every((i) => i < outH.points.length))).toBe(true);
  });

  it('固定内部点三角化：边界 + 指定内部点，不生成新点', () => {
    const pts: [number, number][] = [[0, 0], [20, 0], [20, 20], [0, 20], [5, 10], [14, 12], [50, 50]];
    const tris = triangulateFacesWithInterior(pts, [{ loop: [0, 1, 2, 3] }], [4, 5, 6]);
    expect(areaOf(pts, tris)).toBeCloseTo(400, 3);
    expect(tris.every((t) => t.every((i) => i < 6))).toBe(true);
    expect(tris.some((t) => t.includes(4))).toBe(true);
    expect(tris.some((t) => t.includes(5))).toBe(true);
  });
});

const roundedRectPoints = (): [number, number][] => {
  const pts: [number, number][] = [];
  const w = 21; const h = 4; const r = 1.6;
  const add = (x: number, y: number): void => { pts.push([x, y]); };
  for (let i = 0; i <= 5; i += 1) add(r + ((w - 2 * r) * i) / 5, 0);
  for (let i = 1; i <= 4; i += 1) { const a = -Math.PI / 2 + (Math.PI / 2) * (i / 4); add(w - r + Math.cos(a) * r, r + Math.sin(a) * r); }
  for (let i = 1; i <= 5; i += 1) add(w - r - ((w - 2 * r) * i) / 5, h);
  for (let i = 1; i <= 4; i += 1) { const a = Math.PI / 2 + (Math.PI / 2) * (i / 4); add(r + Math.cos(a) * r, h - r + Math.sin(a) * r); }
  for (let i = 1; i <= 4; i += 1) { const a = Math.PI + (Math.PI / 2) * (i / 4); add(r + Math.cos(a) * r, r + Math.sin(a) * r); }
  return pts;
};

const roundedProto = (): FigProto => {
  const points = roundedRectPoints();
  const bone = { bone: 'root', w: 1 };
  return {
    kind: 'tri',
    engine: 'fig',
    layers: [{ id: 'l1' }],
    bones: [{ id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 10 }],
    parts: [{
      id: 'p1',
      bone: 'root',
      binds: ['root'],
      wts: points.map(() => [bone]),
      box: { x: 0, y: 0, w: 21, h: 4 },
      paint: {
        type: 'shape',
        points,
        faces: [{ loop: points.map((_, i) => i) }],
        tension: 1.6,
        fill: '#fff',
      },
    }],
  };
};

const denseRoundedProto = (): FigProto => {
  const basePoints = roundedRectPoints();
  const points: [number, number][] = [];
  for (let i = 0; i < basePoints.length; i += 1) {
    const a = basePoints[i]!; const b = basePoints[(i + 1) % basePoints.length]!;
    for (let s = 0; s < 4; s += 1) {
      const t = s / 4;
      points.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  const proto = roundedProto();
  const raw = proto.parts[0]!;
  return {
    ...proto,
    parts: [{
      ...raw,
      wts: points.map(() => [{ bone: 'root', w: 1 }]),
      paint: { type: 'shape', points, faces: [{ loop: points.map((_, i) => i) }], tension: 1.6, fill: '#fff' },
    }],
  };
};

describe('真三角面网格：生成 / 拓扑 / 平滑 / 权重 / 渲染', () => {
  it('密集原始边界：三角化落成真三角面，面积守恒、流形、全部三角形正向', () => {
    const next = triangulatePartOf(denseRoundedProto().parts[0] as Part, 3);
    const paint = next.paint;
    if (paint.type !== 'shape' || paint.points === undefined) throw new Error('no shape');
    const points = paint.points;
    const origLoop = points.slice(0, 92).map((_, i) => i);
    let poly = 0;
    for (let i = 0; i < origLoop.length; i += 1) {
      const a = points[origLoop[i]!]!; const b = points[origLoop[(i + 1) % origLoop.length]!]!;
      poly += (a[0] * b[1] - b[0] * a[1]) / 2;
    }
    const polyArea = Math.abs(poly);
    const faces = paint.faces ?? [];
    expect(faces.length).toBeGreaterThan(2);
    expect(faces.every((face) => face.loop.length === 3 && (face.holes?.length ?? 0) === 0)).toBe(true);
    expect(paint.points!.length).toBeGreaterThan(92);
    expect(meshInteriorVerticesOf(paint).size).toBeGreaterThan(20);
    const boundarySet = boundaryVertexSetOf(faces);
    const edges = new Map<string, number>();
    let signed = 0;
    for (const face of faces) {
      const [i, j, k] = face.loop as [number, number, number];
      signed += signedAreaOf(points, [[i, j, k]]);
      for (const [u, v] of [[i, j], [j, k], [k, i]] as const) {
        const key = u < v ? `${u}-${v}` : `${v}-${u}`;
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
    }
    expect(Math.abs(signed - polyArea)).toBeLessThan(polyArea * 0.004);
    expect([...edges.values()].every((count) => count <= 2)).toBe(true);
    expect(boundaryLoopsOf(faces).length).toBe(1);
    expect(boundaryLoopsOf(faces)[0]!.length).toBe(boundarySet.size);
  });

  it('生成后 schema 通过、内部点追加进 points 且 wts 等长、面积与原始轮廓一致', () => {
    const base = roundedProto();
    const before = base.parts[0] as Part;
    const next = triangulatePartOf(before, 4);
    const paint = next.paint;
    if (paint.type !== 'shape' || paint.points === undefined) throw new Error('no shape');
    expect(paint.faces!.length).toBeGreaterThan(2);
    expect(paint.faces!.every((face) => face.loop.length === 3)).toBe(true);
    expect(paint.points.length).toBeGreaterThan(23);
    expect(next.wts?.length).toBe(paint.points.length);
    PrototypeSchema.parse({ ...base, parts: [next] });
    const rawMesh = shapeMeshRawOf(next)!;
    const tris = triangulateFaces(rawMesh.points, rawMesh.faces);
    expect(tris.length).toBe(paint.faces!.length);
    const implicitArea = areaOf(rawMesh.points, tris);
    const explicitArea = areaOf(paint.points, trisOf(paint));
    expect(Math.abs(explicitArea - implicitArea)).toBeLessThan(implicitArea * 0.004);
    // 长条几何不能只剩跨整块的瘦长三角形：内部点要够多。
    expect(meshInteriorVerticesOf(paint).size).toBeGreaterThan(20);
  });

  it('改 tension / 拖点 / 加孤立点都不会剥离或改写真三角面', () => {
    const base = roundedProto();
    const next = triangulatePartOf(base.parts[0]!, 2);
    const paint = next.paint;
    if (paint.type !== 'shape' || paint.points === undefined) throw new Error('no shape');
    const faceCount = paint.faces!.length;
    const proto = { ...base, parts: [next] };
    const moved = editPartOf(proto, {
      k: 'points',
      part: 'p1',
      points: paint.points.map(([x, y], i) => [x + (i === 0 ? 0.1 : 0), y] as [number, number]),
    });
    const movedPaint = moved.parts[0]!.paint;
    expect(movedPaint.type === 'shape' && movedPaint.faces!.length).toBe(faceCount);
    const changed = editPartOf(proto, { k: 'style', part: 'p1', tension: 0.4 });
    const changedPart = changed.parts[0]!;
    const changedPaint = changedPart.paint;
    expect(changedPaint.type === 'shape' && changedPaint.faces).toEqual(paint.faces);
    expect(changedPart.wts?.length).toBe(paint.points.length);
    const topo = editPartOf(proto, { k: 'pointAdd', part: 'p1', point: [10, 2] });
    const topoPaint = topo.parts[0]!.paint;
    expect(topoPaint.type === 'shape' && topoPaint.faces!.length).toBe(faceCount);
    expect(topoPaint.type === 'shape' && topoPaint.points!.length).toBe(paint.points.length + 1);
  });

  it('挖掉面内一个三角面：成为洞边，渲染平滑只沿外边框 / 洞边，实例仍能正常平滑显示', () => {
    const base = roundedProto();
    const next = triangulatePartOf(base.parts[0]!, 3);
    const paint = next.paint;
    if (paint.type !== 'shape' || paint.points === undefined) throw new Error('no shape');
    const boundarySet = boundaryVertexSetOf(paint.faces!);
    const boundaryCount = boundarySet.size;
    const innerIndex = paint.faces!.findIndex((face) => face.loop.every((index) => !boundarySet.has(index)));
    expect(innerIndex).toBeGreaterThanOrEqual(0);
    const holeLoop = paint.faces![innerIndex]!.loop;
    const holeArea = areaOf(paint.points, [holeLoop as [number, number, number]]);
    const proto = { ...base, parts: [next] };
    const after = editPartOf(proto, { k: 'faceDeleteClean', part: 'p1', faces: [innerIndex] });
    const afterPart = after.parts[0]!;
    const afterPaint = afterPart.paint;
    if (afterPaint.type !== 'shape' || afterPaint.points === undefined) throw new Error('no shape');
    expect(afterPaint.faces!.length).toBe(paint.faces!.length - 1);
    expect(afterPaint.points!.length).toBe(paint.points.length);
    expect(afterPart.wts?.length).toBe(paint.points.length);
    // 被删三角的三个顶点从内部顶点变成洞边顶点。
    const interiorBefore = meshInteriorVerticesOf(paint);
    const interiorAfter = meshInteriorVerticesOf(afterPaint);
    expect(interiorAfter.size).toBe(interiorBefore.size - 3);
    for (const index of holeLoop) {
      expect(interiorBefore.has(index)).toBe(true);
      expect(interiorAfter.has(index)).toBe(false);
    }
    const loops = boundaryLoopsOf(afterPaint.faces!);
    expect(loops.length).toBe(2);
    expect(loops.map((ring) => ring.length).sort((a, b) => a - b)).toEqual([3, boundaryCount]);
    // runtime：平滑后的 faces 是「外环 + 洞」，内部顶点坐标不动，重新派生合法三角网。
    const raw = shapeMeshRawOf(afterPart)!;
    const canonical = canonicalShapeMesh(raw, 1.6);
    expect(canonical.faces.length).toBe(1);
    expect(canonical.faces[0]!.holes?.length).toBe(1);
    const fixedCount = interiorAfter.size;
    expect(canonical.points.length).toBe(canonical.boundary + fixedCount);
    const expectedInterior = [...interiorAfter].map((index) => afterPaint.points![index]!);
    const canonicalInterior = canonical.points.slice(canonical.boundary);
    expect(canonicalInterior).toHaveLength(expectedInterior.length);
    for (const point of expectedInterior) expect(canonicalInterior).toContainEqual(point);
    const rest = shapeMeshOf(afterPart)!;
    expect(rest.tris).toBeDefined();
    expect(rest.tris!.every((tri) => tri.every((index) => index < rest.points.length))).toBe(true);
    const rawRemaining = areaOf(afterPaint.points!, trisOf(afterPaint));
    expect(rawRemaining).toBeCloseTo(areaOf(paint.points!, trisOf(paint)) - holeArea, 4);
    expect(rawRemaining).toBeLessThan(areaOf(paint.points!, trisOf(paint)));
    // 双骨弯曲（tension 保持 1.6）仍然不翻转、能正常蒙皮。
    const twoBone = weightedTwoBone();
    const twoBase = triangulatePartOf(twoBone.parts[0]!, 3);
    const twoPaint = twoBase.paint;
    if (twoPaint.type !== 'shape') throw new Error('no shape');
    const twoBoundarySet = boundaryVertexSetOf(twoPaint.faces!);
    const twoInner = twoPaint.faces!.findIndex((face) => face.loop.every((index) => !twoBoundarySet.has(index)));
    const twoHole = editPartOf({ ...twoBone, parts: [twoBase] }, { k: 'faceDeleteClean', part: 'p1', faces: [twoInner] });
    const twoHolePart = twoHole.parts[0]!;
    const twoRest = shapeMeshOf(twoHolePart)!;
    const frames = skinFramesOf(twoHole, { bone1: 12, bone2: -30 });
    const twoDest = skinMeshOf(twoHolePart, frames, 1)!;
    expect(twoDest.tris).toEqual(twoRest.tris);
    const stats = bendStats(twoDest.points, twoRest.points, twoDest.points, twoRest.tris!, 0.2);
    expect(stats.inverted).toBe(0);
    expect(stats.ratio).toBeGreaterThan(0.8);
    expect(stats.ratio).toBeLessThan(1.25);
    // 再开密度重建：保留洞边，不把挖掉的洞填回去，面积只覆盖剩余区域。
    const rebuilt = triangulatePartOf(afterPart, 3);
    const rebuiltPaint = rebuilt.paint;
    if (rebuiltPaint.type !== 'shape' || rebuiltPaint.points === undefined) throw new Error('no shape');
    expect(rebuiltPaint.faces!.every((face) => face.loop.length === 3)).toBe(true);
    expect(boundaryLoopsOf(rebuiltPaint.faces!).length).toBe(2);
    const rebuiltArea = areaOf(rebuiltPaint.points, trisOf(rebuiltPaint));
    expect(rebuiltArea).toBeGreaterThan(rawRemaining * 0.995);
    expect(rebuiltArea).toBeLessThan(rawRemaining * 1.005);
    expect(rebuilt.wts?.length).toBe(rebuiltPaint.points.length);
  });

  const weightedTwoBone = (): FigProto => {
    const base = roundedProto();
    const points = roundedRectPoints();
    const raw = base.parts[0]!;
    const weights = points.map(([x]) => {
      const t = Math.min(1, Math.max(0, (x - 4) / 13));
      return t < 1e-6
        ? [{ bone: 'bone1', w: 1 }]
        : t > 1 - 1e-6
          ? [{ bone: 'bone2', w: 1 }]
          : [{ bone: 'bone1', w: 1 - t }, { bone: 'bone2', w: t }];
    });
    return {
      ...base,
      bones: [
        { id: 'bone1', parent: null, x: 0, y: 2, ang: 0, len: 10 },
        { id: 'bone2', parent: 'bone1', x: 10, y: 2, ang: 0, len: 10 },
      ],
      parts: [{ ...raw, bone: 'bone1', binds: ['bone1', 'bone2'], wts: weights }],
    };
  };

  const bendStats = (pts: readonly (readonly [number, number])[], restPts: readonly (readonly [number, number])[], destPts: readonly (readonly [number, number])[], tris: readonly (readonly [number, number, number])[], invertMinArea = 0) => {
    let inverted = 0; let maxRatio = 0; let totalRest = 0; let totalDest = 0;
    for (const [i, j, k] of tris) {
      const a = restPts[i]!; const b = restPts[j]!; const c = restPts[k]!;
      const da = destPts[i]!; const db = destPts[j]!; const dc = destPts[k]!;
      const ar = ((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
      const ad = ((db[0] - da[0]) * (dc[1] - da[1]) - (dc[0] - da[0]) * (db[1] - da[1])) / 2;
      if (Math.abs(ar) >= invertMinArea && Math.sign(ar) !== Math.sign(ad)) inverted += 1;
      if (Math.abs(ar) > 1e-6) maxRatio = Math.max(maxRatio, Math.abs(ad / ar));
      totalRest += Math.abs(ar);
      totalDest += Math.abs(ad);
    }
    expect(pts.length).toBeGreaterThan(0);
    return { inverted, maxRatio, ratio: totalDest / totalRest };
  };

  it('无 tension 时双骨弯曲：runtime 直接吃真三角面派生 tris，不翻转、面积比受控', () => {
    const twoBone = weightedTwoBone();
    const rawPart = twoBone.parts[0]!;
    const noTensionPart = { ...rawPart, paint: { ...rawPart.paint, tension: 0 } } as Part;
    const next = triangulatePartOf(noTensionPart, 3);
    const posed = { ...twoBone, parts: [next] };
    const frames = skinFramesOf(posed, { bone1: 12, bone2: -30 });
    const rest = shapeMeshOf(next)!;
    const dest = skinMeshOf(next, frames, 1)!;
    const paint = next.paint;
    if (paint.type !== 'shape') throw new Error('no shape');
    const expected = triangulateFaces(paint.points!, paint.faces!);
    expect(rest.tris).toEqual(expected);
    expect(dest.points.length).toBe(rest.points.length);
    expect(dest.faces).toEqual(rest.faces);
    const stats = bendStats(dest.points, rest.points, dest.points, expected);
    expect(stats.inverted).toBe(0);
    expect(stats.maxRatio).toBeLessThan(2.5);
    expect(stats.ratio).toBeGreaterThan(0.8);
    expect(stats.ratio).toBeLessThan(1.25);
  });

  it('tension 平滑是 runtime 派生：只平滑外边框，内部点固定，重新派生三角网后弯曲不翻转', () => {
    const twoBone = weightedTwoBone();
    const next = triangulatePartOf(twoBone.parts[0]!, 3);
    const paint = next.paint;
    if (paint.type !== 'shape' || paint.points === undefined) throw new Error('no shape');
    const posed = { ...twoBone, parts: [next] };
    const frames = skinFramesOf(posed, { bone1: 12, bone2: -30 });
    const rest = shapeMeshOf(next)!;
    const dest = skinMeshOf(next, frames, 1)!;
    expect(rest.tris).toBeDefined();
    expect(dest.tris).toEqual(rest.tris);
    expect(dest.points.length).toBe(rest.points.length);
    expect(dest.faces).toEqual(rest.faces);
    const canonical = canonicalShapeMesh({ points: paint.points, faces: paint.faces!, wires: [] }, 1.6);
    expect(canonical.boundary).toBeGreaterThan(23);
    expect(rest.points.length).toBe(canonical.points.length);
    const interior = meshInteriorVerticesOf(paint);
    expect(canonical.points.length - canonical.boundary).toBe(interior.size);
    const stats = bendStats(dest.points, rest.points, dest.points, rest.tris!);
    expect(stats.inverted).toBe(0);
    expect(stats.maxRatio).toBeLessThan(2.5);
    expect(stats.ratio).toBeGreaterThan(0.8);
    expect(stats.ratio).toBeLessThan(1.25);
  });

  it('tension 平滑对三角化外框的 180° 平角点退化为沿边插点，弯曲时外框不再是长直弦', () => {
    const ring: [number, number][] = [
      [-9, 0], [-4.5, 0], [0, 0], [4.5, 0], [9, 0],
      [9, 3], [4.5, 3], [0, 3], [-4.5, 3], [-9, 3],
    ];
    const points: [number, number][] = [...ring, [0, 1.5]];
    const faces = ring.map((_, i) => ({ loop: [i, (i + 1) % ring.length, 10] }));
    const weights = points.map(([x]) => {
      const t = Math.min(1, Math.max(0, (x + 9) / 18));
      return t < 1e-6
        ? [{ bone: 'bone1', w: 1 }]
        : t > 1 - 1e-6
          ? [{ bone: 'bone2', w: 1 }]
          : [{ bone: 'bone1', w: 1 - t }, { bone: 'bone2', w: t }];
    });
    const proto: FigProto = {
      kind: 'tri',
      engine: 'fig',
      layers: [{ id: 'l1' }],
      bones: [
        { id: 'bone1', parent: null, x: -9, y: 1.5, ang: 0, len: 9 },
        { id: 'bone2', parent: 'bone1', x: 0, y: 1.5, ang: 0, len: 9 },
      ],
      parts: [{
        id: 'p1',
        bone: 'bone1',
        binds: ['bone1', 'bone2'],
        wts: weights,
        box: { x: -9, y: 0, w: 18, h: 3 },
        paint: { type: 'shape', points, faces, tension: 1.6, fill: '#fff' },
      }],
    };
    const part = proto.parts[0]!;
    const canonical = canonicalShapeMesh({ points, faces, wires: [] }, 1.6);
    const boundary = canonical.points.slice(0, canonical.boundary);
    // 上下边的 6 个 180° 平角点不能直接丢掉：应各自退化成沿边细分点串。
    const flatEdgeSubdivisions = boundary.filter(([x, y]) =>
      (Math.abs(y) < 1e-6 || Math.abs(y - 3) < 1e-6) && x > -7 && x < 7);
    expect(flatEdgeSubdivisions.length).toBeGreaterThan(30);
    const loop = canonical.faces[0]!.loop;
    let restMaxEdge = 0;
    for (let i = 0; i < loop.length; i += 1) {
      const a = canonical.points[loop[i]!]!;
      const b = canonical.points[loop[(i + 1) % loop.length]!]!;
      restMaxEdge = Math.max(restMaxEdge, Math.hypot(a[0] - b[0], a[1] - b[1]));
    }
    expect(restMaxEdge).toBeLessThan(1);
    const dest = skinMeshOf(part, skinFramesOf(proto, { bone1: 12, bone2: -30 }), 1)!;
    let bentMaxEdge = 0;
    for (let i = 0; i < loop.length; i += 1) {
      const a = dest.points[loop[i]!]!;
      const b = dest.points[loop[(i + 1) % loop.length]!]!;
      bentMaxEdge = Math.max(bentMaxEdge, Math.hypot(a[0] - b[0], a[1] - b[1]));
    }
    expect(bentMaxEdge).toBeLessThan(2);
  });

  it('渲染时 texturedMesh 收到 runtime 派生三角网（平滑边界索引，而非原始编辑索引）', () => {
    const base = roundedProto();
    const next = triangulatePartOf(base.parts[0]!, 3);
    const paint = next.paint;
    if (paint.type !== 'shape' || paint.points === undefined) throw new Error('no shape');
    const proto = editPartOf({ ...base, parts: [next] }, {
      k: 'style', part: 'p1', texture: { src: 'media/tex/a.png', rect: { x: 0, y: 0, w: 21, h: 4 } },
    });
    let got: readonly (readonly [number, number, number])[] = [];
    let restLen = 0;
    let destLen = 0;
    const raster: Raster = {
      save: () => {}, restore: () => {}, translate: () => {}, rotate: () => {}, scale: () => {}, alpha: () => {},
      rect: () => {}, path: () => {}, mesh: () => {}, text: () => {},
      texturedMesh: (rest: readonly (readonly [number, number])[], dest: readonly (readonly [number, number])[], tris: readonly (readonly [number, number, number])[], _spec: TexturePaintSpec) => {
        got = tris; restLen = rest.length; destLen = dest.length;
      },
    };
    drawFig(proto, {}, raster, world(0, 0), undefined, undefined, 1, 0);
    const rest = shapeMeshOf(next)!;
    expect(rest.tris).toBeDefined();
    expect(got).toEqual(rest.tris);
    expect(restLen).toBe(rest.points.length);
    expect(destLen).toBe(rest.points.length);
    expect(got.every((t) => t.every((i) => i < rest.points.length))).toBe(true);
    const canonical = canonicalShapeMesh({ points: paint.points, faces: paint.faces!, wires: [] }, 1.6);
    expect(canonical.boundary).toBeGreaterThan(23);
  });
});