// B8i · 绘画台的"拖角改盒"几何：把手位置、世界点 → 局部、拖角 → 新盒
//
// 只测纯函数（`partHandlesOf`）：画布上的指针事件是薄壳，把几何算对才是这事的核心。
// 三条硬要求：把手落在**画出来的**四个角上（含骨转与 unit）、带 `rot` 的部件点集给转过的世界点
// 且 toLocal/toWorld 互逆、拖角时对角固定且宽高至少 1。
import { describe, expect, it } from 'vitest';
import { PrototypeSchema } from '../../contract/schema/index';
import { partHandlesOf } from '../../host/paint/canvas/paint-geom';

const parse = (raw: unknown) => {
  const result = PrototypeSchema.safeParse(raw);
  if (!result.success) throw new Error(JSON.stringify(result.error.issues));
  if (result.data.engine !== 'fig') throw new Error('不是 fig 原型');
  return result.data;
};

const rig = (ang = 0, extra: Record<string, unknown> = {}) =>
  parse({
    kind: 'arm',
    engine: 'fig',
    layers: [{ id: 'layer1', name: '图层 1' }],
    bones: [
      { id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 },
      { id: 'upper', parent: 'root', x: 0, y: 0, ang, len: 120 },
    ],
    parts: [{ id: 'hand', bone: 'upper', box: { x: 0, y: -10, w: 20, h: 20 }, paint: { type: 'shape', fill: '#fff' }, ...extra }],
  });

describe('partHandlesOf · 把手', () => {
  it('无骨件：把手就是盒的四角，与 figPartBoxes 的盒一致', () => {
    const proto = parse({
      kind: 'card',
      engine: 'fig',
      layers: [{ id: 'layer1', name: '图层 1' }],
      bones: [{ id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 }],
      parts: [{ id: 'body', box: { x: 0, y: 0, w: 320, h: 200 }, paint: { type: 'shape', fill: '#fff' } }],
    });
    const handles = partHandlesOf(proto, 'body')!;
    expect(handles.corners).toEqual([
      { x: 0, y: 0 },
      { x: 320, y: 0 },
      { x: 320, y: 200 },
      { x: 0, y: 200 },
    ]);
  });

  it('挂骨且骨静息角 90°：把手仍在静息原型空间（几何不随静息骨帧转）', () => {
    const handles = partHandlesOf(rig(90), 'hand')!;
    // 2026-12-18 绑定脱钩：几何 / 把手都以静息原型坐标为准，骨静息角只影响姿态变形。
    expect(handles.corners[0]!.x).toBeCloseTo(0, 6);
    expect(handles.corners[0]!.y).toBeCloseTo(-10, 6);
    expect(handles.corners[1]!.x).toBeCloseTo(20, 6);
    expect(handles.corners[1]!.y).toBeCloseTo(-10, 6);
  });

  it('`unit` 要进把手：unit=2 时角点翻倍', () => {
    const handles = partHandlesOf(parse({ ...rig(0), unit: 2 }), 'hand')!;
    expect(handles.corners[1]).toMatchObject({ x: 40, y: -20 });
  });

  it('带 `rot` 的部件：角点给转过的；显式点集给世界点，local/edges/faces 非空，toLocal/toWorld 互逆', () => {
    const paint = { type: 'shape', points: [[0, -10], [20, -10], [20, 10], [0, 10]], faces: [{ loop: [0, 1, 2, 3] }] };
    const handles = partHandlesOf(rig(0, { rot: 30, paint }), 'hand')!;
    // 盒 (0,-10,20,20) 绕盒中心 (10,0) 转 30°；点集与盒同形，世界点 = 转过的角点
    const expected = [
      { x: 6.3397, y: -13.6603 },
      { x: 23.6603, y: -3.6603 },
      { x: 13.6603, y: 13.6603 },
      { x: -3.6603, y: 3.6603 },
    ];
    expected.forEach((point, i) => {
      expect(handles.corners[i]!.x).toBeCloseTo(point.x, 3);
      expect(handles.corners[i]!.y).toBeCloseTo(point.y, 3);
      expect(handles.points?.[i]!.x).toBeCloseTo(point.x, 3);
      expect(handles.points?.[i]!.y).toBeCloseTo(point.y, 3);
    });
    // 原始点集 / 边 / 面永远给（命中与加点都在原始点空间）
    expect(handles.local).toEqual(paint.points);
    expect(handles.edges).not.toBeNull();
    expect(handles.faces).not.toBeNull();
    // 往返：toLocal(toWorld(p)) = p（骨帧为单位阵时即绕支点反转 30°）
    for (const pair of paint.points as readonly number[][]) {
      const px = pair[0]!;
      const py = pair[1]!;
      const back = handles.toLocal(handles.toWorld({ x: px, y: py }));
      expect(back.x).toBeCloseTo(px, 6);
      expect(back.y).toBeCloseTo(py, 6);
    }
    expect(partHandlesOf(rig(), 'nope')).toBeNull();
  });

  it('显式点集同时给世界点与原始点：静息空间下世界点等于原始点（无骨静息帧变换）', () => {
    const paint = { type: 'shape', points: [[0, -10], [20, -10], [20, 10], [0, 10]], faces: [{ loop: [0, 1, 2, 3] }] };
    const handles = partHandlesOf(rig(90, { paint }), 'hand')!;
    expect(handles.local).toEqual(paint.points);
    expect(handles.points?.[0]!.x).toBeCloseTo(0, 6);
    expect(handles.points?.[0]!.y).toBeCloseTo(-10, 6);
  });
});

describe('partHandlesOf · 拖角', () => {
  it('拖右下角：左上固定，盒跟着指针', () => {
    const handles = partHandlesOf(rig(), 'hand')!;
    expect(handles.boxFrom(2, { x: 60, y: 40 })).toEqual({ x: 0, y: -10, w: 60, h: 50 });
  });

  it('拖过对角：不出现负宽高，盒翻到另一侧（对角仍固定）', () => {
    const handles = partHandlesOf(rig(), 'hand')!;
    expect(handles.boxFrom(2, { x: -30, y: -50 })).toEqual({ x: -30, y: -50, w: 30, h: 40 });
  });

  it('拖到对角上：宽高收到 1，不退化成 0（0 宽的盒量出来看不见）', () => {
    const handles = partHandlesOf(rig(), 'hand')!;
    expect(handles.boxFrom(2, { x: 0, y: -10 })).toEqual({ x: 0, y: -10, w: 1, h: 1 });
  });

  it('带 `rot` 时拖角：先把指针退回没转的局部系，固定角仍在原世界位置', () => {
    const handles = partHandlesOf(rig(0, { rot: 90 }), 'hand')!;
    // 右下角转后在 (0,10)；拖到它绕支点再转 90° 后的 (0,20)，局部退回去是 (30,10)，盒扩到 30×20。
    expect(handles.boxFrom(2, { x: 0, y: 20 })).toEqual({ x: 0, y: -10, w: 30, h: 20 });
  });

  it('边中柄：上 / 右 / 下 / 左各只动一个轴；带 `rot` 不给边中柄', () => {
    const handles = partHandlesOf(rig(), 'hand')!;
    expect(handles.sides).toEqual([
      { x: 10, y: -10 },
      { x: 20, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 0 },
    ]);
    expect(handles.boxFrom(4, { x: 5, y: -30 })).toEqual({ x: 0, y: -30, w: 20, h: 40 });
    expect(handles.boxFrom(5, { x: 30, y: 5 })).toEqual({ x: 0, y: -10, w: 30, h: 20 });
    expect(handles.boxFrom(6, { x: 5, y: 0 })).toEqual({ x: 0, y: -10, w: 20, h: 10 });
    expect(handles.boxFrom(7, { x: -10, y: 5 })).toEqual({ x: -10, y: -10, w: 30, h: 20 });
    expect(partHandlesOf(rig(0, { rot: 45 }), 'hand')!.sides).toEqual([]);
  });
});
