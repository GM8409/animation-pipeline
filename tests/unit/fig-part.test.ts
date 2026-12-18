// B8h · 改部件"形"：盒 / 圆角。对象态在绘画台上能改的就这两样（draw 的 `shape` 面板）
//
// 三条硬要求与 `fig-edit` 同源：不可变、改完过 `PrototypeSchema`、该拒的明确抛。
// `partBoxesOf` 是"命中框 / 画布虚线框"共用的那一条几何，与 `measureFig` 同源。
import { describe, expect, it } from 'vitest';
import { PrototypeSchema } from '../../contract/schema/index';
import type { Prototype } from '../../contract/schema/prototype';
import { measureFig } from '../../runtime/interpreters/fig';
import { editPartOf, partBoxesOf } from '../../runtime/interpreters/fig-part';
import { cornersOf, IDENTITY_FRAME } from '../../runtime/interpreters/fig-frames';

const parse = (raw: unknown): Extract<Prototype, { engine: 'fig' }> => {
  const result = PrototypeSchema.safeParse(raw);
  if (!result.success) throw new Error(JSON.stringify(result.error.issues));
  if (result.data.engine !== 'fig') throw new Error(`不是 fig 原型：${result.data.engine}`);
  return result.data;
};

/** 一根朝 +x 的骨，部件 hand 挂在它下面（box 左上 (0,-10)，20×20）。 */
const rigged = (ang = 0, bone = 'upper') =>
  parse({
    kind: 'arm',
    engine: 'fig',
    layers: [{ id: 'layer1', name: '图层 1' }],
    bones: [
      { id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 },
      { id: 'upper', parent: 'root', x: 0, y: 0, ang, len: 120 },
    ],
    parts: [{ id: 'hand', bone, box: { x: 0, y: -10, w: 20, h: 20 }, paint: { type: 'shape', fill: '#fff' } }],
  });

describe('editPartOf · 改盒', () => {
  it('改 hand 的盒：新原型变、旧原型不动、还能过 schema', () => {
    const before = rigged();
    const after = parse(editPartOf(before, { k: 'box', part: 'hand', box: { x: 10, y: -20, w: 30, h: 40 } }));
    expect(after.parts[0]?.box).toEqual({ x: 10, y: -20, w: 30, h: 40 });
    expect(before.parts[0]?.box).toEqual({ x: 0, y: -10, w: 20, h: 20 });
    // 骨一个数都不动：改形不改结构
    expect(after.bones).toEqual(before.bones);
  });

  it('宽或高不为正就抛（退化成线的盒子量出来是 0，画面上像部件消失了）', () => {
    expect(() => editPartOf(rigged(), { k: 'box', part: 'hand', box: { x: 0, y: 0, w: 0, h: 10 } })).toThrow(/宽高为正/);
    expect(() => editPartOf(rigged(), { k: 'box', part: 'nope', box: { x: 0, y: 0, w: 1, h: 1 } })).toThrow(/没有部件/);
  });
});

describe('editPartOf · 别名与删除', () => {
  it('改别名只动 name，不动 id / 骨 / 几何', () => {
    const before = rigged();
    const after = parse(editPartOf(before, { k: 'rename', part: 'hand', name: '右手' }));
    expect(after.parts[0]?.name).toBe('右手');
    expect(after.parts[0]?.id).toBe('hand');
    expect(after.parts[0]?.box).toEqual(before.parts[0]?.box);
    expect(after.bones).toEqual(before.bones);
  });

  it('别名清空用 null；空串与超 24 字拒', () => {
    const named = parse(editPartOf(rigged(), { k: 'rename', part: 'hand', name: '右手' }));
    const cleared = parse(editPartOf(named, { k: 'rename', part: 'hand', name: null }));
    expect(cleared.parts[0]?.name).toBeUndefined();
    expect(() => editPartOf(rigged(), { k: 'rename', part: 'hand', name: '   ' })).toThrow(/1–24/);
    expect(() => editPartOf(rigged(), { k: 'rename', part: 'hand', name: 'x'.repeat(25) })).toThrow(/1–24/);
  });

  it('删部件：整块消失；空素材仍合法', () => {
    const out = parse(editPartOf(rigged(), { k: 'partDelete', part: 'hand' }));
    expect(out.parts).toEqual([]);
    expect(() => editPartOf(rigged(), { k: 'partDelete', part: 'nope' })).toThrow(/没有部件/);
  });
});

describe('editPartOf · 改圆角', () => {
  it('矩形 + 圆角能改，0 也是合法值（方角）', () => {
    const out = parse(editPartOf(rigged(), { k: 'radius', part: 'hand', radius: 0 }));
    expect(out.parts[0]?.paint).toMatchObject({ type: 'shape', radius: 0 });
  });

  it('带 `path` 的画法没有圆角可改：明确抛，不静默写一个没用的字段', () => {
    const pathy = parse({
      kind: 'star',
      engine: 'fig',
      layers: [{ id: 'layer1', name: '图层 1' }],
      bones: [{ id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 }],
      parts: [
        { id: 'star', bone: 'root', box: { x: 0, y: 0, w: 20, h: 20 }, paint: { type: 'shape', path: 'M0 0 L10 10 Z' } },
      ],
    });
    expect(() => editPartOf(pathy, { k: 'radius', part: 'star', radius: 4 })).toThrow(/圆角/);
    expect(() => editPartOf(rigged(), { k: 'radius', part: 'hand', radius: -1 })).toThrow(/圆角/);
  });
});

describe('editPartOf · 画法四项', () => {
  const square = () =>
    parse({
      kind: 'box',
      engine: 'fig',
      layers: [{ id: 'layer1', name: '图层 1' }],
      bones: [{ id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 }],
      parts: [
        {
          id: 'body',
          bone: 'root',
          box: { x: 0, y: 0, w: 20, h: 20 },
          paint: { type: 'shape', points: [[0, 0], [20, 0], [20, 20], [0, 20]], faces: [{ loop: [0, 1, 2, 3] }] },
        },
      ],
    });

  it('填色 / 描边 / 线宽 / 平滑都能写，旧原型不动', () => {
    const before = square();
    const out = parse(editPartOf(before, { k: 'style', part: 'body', fill: '#123456', stroke: '#abcdef', lineWidth: 2, tension: 0.8 }));
    expect(out.parts[0]?.paint).toMatchObject({ fill: '#123456', stroke: '#abcdef', lineWidth: 2, tension: 0.8 });
    expect(before.parts[0]?.paint).toMatchObject({ type: 'shape' });
    expect((before.parts[0]?.paint as { fill?: string }).fill).toBeUndefined();
  });

  it('`null` 是删键，不是写空串', () => {
    const withStyle = parse(editPartOf(square(), { k: 'style', part: 'body', fill: '#123456', tension: 0.8 }));
    const out = parse(editPartOf(withStyle, { k: 'style', part: 'body', fill: null, tension: null }));
    const paint = out.parts[0]?.paint as { fill?: string; tension?: number };
    expect(paint.fill).toBeUndefined();
    expect(paint.tension).toBeUndefined();
  });

  it('没点集就没有平滑；线宽 / 空串 / 非图形都明确拒', () => {
    expect(() => editPartOf(rigged(), { k: 'style', part: 'hand', tension: 0.5 })).toThrow(/显式点集/);
    expect(() => editPartOf(square(), { k: 'style', part: 'body', lineWidth: -1 })).toThrow(/线宽/);
    expect(() => editPartOf(square(), { k: 'style', part: 'body', fill: '' })).toThrow(/空串/);
    const texty = parse({
      kind: 'label',
      engine: 'fig',
      layers: [{ id: 'layer1', name: '图层 1' }],
      bones: [{ id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 }],
      parts: [{ id: 'label', bone: 'root', box: { x: 0, y: 0, w: 20, h: 10 }, paint: { type: 'text', text: 'hi', fontSize: 12 } }],
    });
    expect(() => editPartOf(texty, { k: 'style', part: 'label', fill: '#fff' })).toThrow(/不是图形画法/);
  });
});

describe('editPartOf · 拖点', () => {
  const square = () =>
    parse({
      kind: 'box',
      engine: 'fig',
      layers: [{ id: 'layer1', name: '图层 1' }],
      bones: [{ id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 }],
      parts: [
        {
          id: 'body',
          bone: 'root',
          box: { x: 0, y: 0, w: 20, h: 20 },
          paint: { type: 'shape', points: [[0, 0], [20, 0], [20, 20], [0, 20]], faces: [{ loop: [0, 1, 2, 3] }] },
        },
      ],
    });

  it('挪一个点：点集换掉，box 跟着重算，面环不动', () => {
    const after = parse(editPartOf(square(), { k: 'points', part: 'body', points: [[0, 0], [30, 0], [20, 20], [0, 20]] }));
    expect(after.parts[0]?.paint).toMatchObject({
      type: 'shape',
      points: [[0, 0], [30, 0], [20, 20], [0, 20]],
      faces: [{ loop: [0, 1, 2, 3] }],
    });
    expect(after.parts[0]?.box).toEqual({ x: 0, y: 0, w: 30, h: 20 });
  });

  it('点数量变了就抛：增删点走拓扑操作', () => {
    expect(() => editPartOf(square(), { k: 'points', part: 'body', points: [[0, 0], [20, 0], [20, 20]] })).toThrow(/加点\/删点/);
  });

  it('紧凑矩形没有可编辑点集；带自转的显式点集允许，盒从原始点重算、rot 保留', () => {
    expect(() => editPartOf(rigged(), { k: 'points', part: 'hand', points: [] })).toThrow(/最终点集/);
    const turned = parse({ ...square(), parts: [{ ...square().parts[0]!, rot: 12 }] });
    const after = parse(editPartOf(turned, { k: 'points', part: 'body', points: [[0, 0], [30, 0], [20, 20], [0, 20]] }));
    const part = after.parts[0]!;
    expect(part.paint.type === 'shape' && part.paint.points).toEqual([[0, 0], [30, 0], [20, 20], [0, 20]]);
    // box 从原始点（自转之前）重算，不是旋转后的视觉外接盒；rot 原样保留
    expect(part.box).toEqual({ x: 0, y: 0, w: 30, h: 20 });
    expect(part.rot).toBe(12);
  });

  it('点退化成零宽/零高就抛：盒必须宽高为正', () => {
    expect(() => editPartOf(square(), { k: 'points', part: 'body', points: [[0, 0], [0, 0], [0, 0], [0, 0]] })).toThrow(/零宽\/零高/);
  });

  it('边上加点：点表 +1，面环插入新索引，盒不变', () => {
    const after = parse(editPartOf(square(), { k: 'pointInsert', part: 'body', a: 0, b: 1, point: [10, 0] }));
    expect(after.parts[0]?.paint).toMatchObject({ points: [[0, 0], [10, 0], [20, 0], [20, 20], [0, 20]], faces: [{ loop: [0, 1, 2, 3, 4] }] });
    expect(after.parts[0]?.box).toEqual({ x: 0, y: 0, w: 20, h: 20 });
  });

  it('删点：点表 -1，面环重排，盒从剩余点重算', () => {
    const after = parse(editPartOf(square(), { k: 'pointDelete', part: 'body', index: 1 }));
    expect(after.parts[0]?.paint).toMatchObject({ points: [[0, 0], [20, 20], [0, 20]], faces: [{ loop: [0, 1, 2] }] });
    expect(after.parts[0]?.box).toEqual({ x: 0, y: 0, w: 20, h: 20 });
  });

  it('删掉唯一的凸点：盒收缩到剩余点', () => {
    const shape = parse({
      ...square(),
      parts: [{ ...square().parts[0]!, box: { x: 0, y: 0, w: 40, h: 20 }, paint: { type: 'shape', points: [[0, 0], [40, 0], [20, 10], [0, 20]], faces: [{ loop: [0, 1, 2, 3] }] } }],
    });
    const after = parse(editPartOf(shape, { k: 'pointDelete', part: 'body', index: 1 }));
    expect(after.parts[0]?.box).toEqual({ x: 0, y: 0, w: 20, h: 20 });
  });

  it('面内加点：点表 +1，面环不动，盒不变', () => {
    const after = parse(editPartOf(square(), { k: 'pointAdd', part: 'body', point: [10, 10] }));
    expect(after.parts[0]?.paint).toMatchObject({ points: [[0, 0], [20, 0], [20, 20], [0, 20], [10, 10]], faces: [{ loop: [0, 1, 2, 3] }] });
    expect(after.parts[0]?.box).toEqual({ x: 0, y: 0, w: 20, h: 20 });
  });

  it('连接两点：加一条 wire，面环与盒不动', () => {
    const loose = parse(editPartOf(square(), { k: 'pointAdd', part: 'body', point: [10, 10] }));
    const after = parse(editPartOf(loose, { k: 'pointConnect', part: 'body', a: 0, b: 4 }));
    expect(after.parts[0]?.paint).toMatchObject({ wires: [[0, 4]] });
    expect(after.parts[0]?.box).toEqual({ x: 0, y: 0, w: 20, h: 20 });
  });

  it('删边：面销毁、边消失，剩余边降成 wire；点与盒不动', () => {
    const after = parse(editPartOf(square(), { k: 'edgeDelete', part: 'body', edges: [[0, 1]] }));
    expect(after.parts[0]?.paint).toMatchObject({ points: [[0, 0], [20, 0], [20, 20], [0, 20]], faces: [], wires: [[1, 2], [2, 3], [3, 0]] });
    expect(after.parts[0]?.box).toEqual({ x: 0, y: 0, w: 20, h: 20 });
  });

  it('删面：面消失，四条边界边留成 wire', () => {
    const after = parse(editPartOf(square(), { k: 'faceDelete', part: 'body', faces: [0] }));
    expect(after.parts[0]?.paint).toMatchObject({ points: [[0, 0], [20, 0], [20, 20], [0, 20]], faces: [], wires: [[0, 1], [1, 2], [2, 3], [3, 0]] });
  });

  it('加点找不到边：明确抛', () => {
    expect(() => editPartOf(square(), { k: 'pointInsert', part: 'body', a: 0, b: 2, point: [10, 10] })).toThrow(/没有边/);
  });
});

describe('editPartOf · 刚性自转', () => {
  it('绕自身盒中心转 90°：rot 记 90、pivot 落在盒中心、盒不动', () => {
    const out = parse(editPartOf(rigged(), { k: 'rotate', part: 'hand', deg: 90, origin: [10, 0] }));
    expect(out.parts[0]?.rot).toBe(90);
    expect(out.parts[0]?.pivot).toEqual([10, 0]);
    expect(out.parts[0]?.box).toEqual({ x: 0, y: -10, w: 20, h: 20 });
    expect(out.bones).toEqual(rigged().bones);
  });

  it('绕远处点转 90°：原始点整体平移、支点跟着搬，角点落到刚体旋转的位置', () => {
    const before = parse({
      kind: 'box',
      engine: 'fig',
      layers: [{ id: 'layer1', name: '图层 1' }],
      bones: [],
      parts: [
        {
          id: 'body',
          box: { x: 0, y: 0, w: 20, h: 20 },
          paint: { type: 'shape', points: [[0, 0], [20, 0], [20, 20], [0, 20]] },
        },
      ],
    });
    const out = parse(editPartOf(before, { k: 'rotate', part: 'body', deg: 90, origin: [50, 0] }));
    const part = out.parts[0]!;
    // 支点 (10,10) 绕 (50,0) 转 90° → (40,-40)；原始点跟着平移 (30,-50)
    expect(part.rot).toBe(90);
    expect(part.pivot).toEqual([40, -40]);
    expect(part.box).toEqual({ x: 30, y: -50, w: 20, h: 20 });
    expect(part.paint).toMatchObject({ points: [[30, -50], [50, -50], [50, -30], [30, -30]] });
    // 渲染口径：原始点 (30,-50) 绕 pivot (40,-40) 转 90° → 刚体旋转后的 (50,-50)
    const corners = cornersOf(part, IDENTITY_FRAME, 1);
    expect(corners[0]![0]).toBeCloseTo(50, 6);
    expect(corners[0]![1]).toBeCloseTo(-50, 6);
  });

  it('同一支点转 +90 再 -90：回到原形（rot / pivot 都删掉）', () => {
    const before = parse({
      kind: 'box',
      engine: 'fig',
      layers: [{ id: 'layer1', name: '图层 1' }],
      bones: [],
      parts: [
        {
          id: 'body',
          box: { x: 0, y: 0, w: 20, h: 20 },
          paint: { type: 'shape', points: [[0, 0], [20, 0], [20, 20], [0, 20]] },
        },
      ],
    });
    const once = editPartOf(before, { k: 'rotate', part: 'body', deg: 90, origin: [50, 0] });
    const back = parse(editPartOf(once, { k: 'rotate', part: 'body', deg: -90, origin: [50, 0] }));
    const part = back.parts[0]!;
    expect(part.rot).toBeUndefined();
    expect(part.pivot).toBeUndefined();
    expect(part.box).toEqual({ x: 0, y: 0, w: 20, h: 20 });
    part.paint.type === 'shape' &&
      part.paint.points?.forEach(([x, y], i) => {
        const base = [[0, 0], [20, 0], [20, 20], [0, 20]][i]!;
        expect(x).toBeCloseTo(base[0]!, 3);
        expect(y).toBeCloseTo(base[1]!, 3);
      });
  });

  it('0° 是空操作；未知部件 / 非有限数 / path 画法明确抛', () => {
    const before = rigged();
    expect(editPartOf(before, { k: 'rotate', part: 'hand', deg: 0, origin: [0, 0] })).toBe(before);
    expect(() => editPartOf(before, { k: 'rotate', part: 'nope', deg: 10, origin: [0, 0] })).toThrow(/没有部件/);
    expect(() => editPartOf(before, { k: 'rotate', part: 'hand', deg: Number.NaN, origin: [0, 0] })).toThrow(/有限数/);
    const pathy = parse({
      kind: 'star',
      engine: 'fig',
      layers: [{ id: 'layer1', name: '图层 1' }],
      bones: [],
      parts: [{ id: 'star', box: { x: 0, y: 0, w: 10, h: 10 }, paint: { type: 'shape', path: 'M0 0 L10 10' } }],
    });
    expect(() => editPartOf(pathy, { k: 'rotate', part: 'star', deg: 10, origin: [0, 0] })).toThrow(/path/);
  });

  it('转过的块平移：支点跟着盒中心一起搬；缩放不动支点（draw 的 instMove / instScale）', () => {
    const before = parse({
      kind: 'box',
      engine: 'fig',
      layers: [{ id: 'layer1', name: '图层 1' }],
      bones: [],
      parts: [{ id: 'body', box: { x: 0, y: 0, w: 20, h: 20 }, paint: { type: 'shape', points: [[0, 0], [20, 0], [20, 20], [0, 20]] } }],
    });
    const turned = editPartOf(before, { k: 'rotate', part: 'body', deg: 90, origin: [50, 0] });
    const moved = editPartOf(turned, { k: 'box', part: 'body', box: { x: 40, y: 10, w: 20, h: 20 } });
    expect(moved.parts[0]?.pivot).toEqual([50, 20]);
    const scaled = editPartOf(moved, { k: 'box', part: 'body', box: { x: 40, y: 10, w: 40, h: 40 } });
    expect(scaled.parts[0]?.pivot).toEqual([50, 20]);
  });

  it('rotateAll 是原子操作：有一块不认识就整批不写', () => {
    const before = rigged();
    expect(() =>
      editPartOf(before, {
        k: 'rotateAll',
        edits: [
          { part: 'hand', deg: 10, origin: [0, 0] },
          { part: 'nope', deg: 10, origin: [0, 0] },
        ],
      }),
    ).toThrow(/没有部件/);
    expect(before.parts[0]?.rot).toBeUndefined();
  });
});

describe('editPartOf · 等比缩放', () => {
  it('紧凑矩形绕自身中心缩 2 倍：盒随缩，点集不存在也不报错', () => {
    const out = parse(editPartOf(rigged(), { k: 'scale', part: 'hand', factor: 2, origin: [10, 0] }));
    expect(out.parts[0]?.box).toEqual({ x: -10, y: -20, w: 40, h: 40 });
    expect(out.parts[0]?.rot).toBeUndefined();
    expect(out.parts[0]?.pivot).toBeUndefined();
  });

  it('转过的块缩 2 倍：rot 原样、支点按同一中心缩放，角点就是“相似变换后的角点”', () => {
    const before = parse({
      kind: 'box',
      engine: 'fig',
      layers: [{ id: 'layer1', name: '图层 1' }],
      bones: [],
      parts: [{ id: 'body', box: { x: 0, y: 0, w: 20, h: 20 }, paint: { type: 'shape', points: [[0, 0], [20, 0], [20, 20], [0, 20]] } }],
    });
    const turned = editPartOf(before, { k: 'rotate', part: 'body', deg: 90, origin: [50, 0] });
    const out = parse(editPartOf(turned, { k: 'scale', part: 'body', factor: 2, origin: [50, 0] }));
    const part = out.parts[0]!;
    expect(part.rot).toBe(90);
    // 支点 (40,-40) 绕 (50,0) 缩 2 倍 → (30,-80)
    expect(part.pivot).toEqual([30, -80]);
    const corners = cornersOf(part, IDENTITY_FRAME, 1);
    const base = cornersOf(turned.parts[0]!, IDENTITY_FRAME, 1);
    base.forEach(([x, y], i) => {
      expect(corners[i]![0]).toBeCloseTo(50 + (x - 50) * 2, 4);
      expect(corners[i]![1]).toBeCloseTo(0 + (y - 0) * 2, 4);
    });
  });

  it('1 倍是空操作；0 / 非有限 / 未知部件 / path 画法明确抛', () => {
    const before = rigged();
    expect(editPartOf(before, { k: 'scale', part: 'hand', factor: 1, origin: [0, 0] })).toBe(before);
    expect(() => editPartOf(before, { k: 'scale', part: 'hand', factor: 0, origin: [0, 0] })).toThrow(/正的有限数/);
    expect(() => editPartOf(before, { k: 'scale', part: 'hand', factor: Number.NaN, origin: [0, 0] })).toThrow(/正的有限数/);
    expect(() => editPartOf(before, { k: 'scale', part: 'nope', factor: 2, origin: [0, 0] })).toThrow(/没有部件/);
    const pathy = parse({
      kind: 'star',
      engine: 'fig',
      layers: [{ id: 'layer1', name: '图层 1' }],
      bones: [],
      parts: [{ id: 'star', box: { x: 0, y: 0, w: 10, h: 10 }, paint: { type: 'shape', path: 'M0 0 L10 10' } }],
    });
    expect(() => editPartOf(pathy, { k: 'scale', part: 'star', factor: 2, origin: [0, 0] })).toThrow(/path/);
  });

  it('scaleAll 是原子操作：有一块不认识就整批不写', () => {
    const before = rigged();
    expect(() =>
      editPartOf(before, {
        k: 'scaleAll',
        edits: [
          { part: 'hand', factor: 2, origin: [0, 0] },
          { part: 'nope', factor: 2, origin: [0, 0] },
        ],
      }),
    ).toThrow(/没有部件/);
    expect(before.parts[0]?.box).toEqual({ x: 0, y: -10, w: 20, h: 20 });
  });
});

describe('partBoxesOf · 世界盒', () => {
  it('无骨件就是实例局部盒；挂骨后随骨走（转 90° 时宽高互换）', () => {
    const flat = partBoxesOf(rigged(0), {})[0]!;
    expect(flat).toEqual({ id: 'hand', box: { x: 0, y: -10, w: 20, h: 20 } });
    const turned = partBoxesOf(rigged(0), { upper: 90 })[0]!;
    // 几何存静息原型空间；姿态 upper=90 绕骨原点转：(x,y) → (-y,x)，
    // 局部 (0..20, -10..10) → 世界 (-10..10, 0..20)
    expect(turned.box.w).toBeCloseTo(20, 6);
    expect(turned.box.h).toBeCloseTo(20, 6);
    expect(turned.box.x).toBeCloseTo(-10, 6);
    expect(turned.box.y).toBeCloseTo(0, 6);
  });

  it('与 `measureFig` 同源：整张的盒 = 各部件盒的并集', () => {
    const proto = rigged(30);
    const only = partBoxesOf(proto, {})[0]!.box;
    expect(measureFig(proto, {})).toEqual(only);
  });
});
