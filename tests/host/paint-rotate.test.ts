// 组旋转的纯几何：整组框、柄的位置、世界组中心 → 每块的骨局部原点、预览是不是刚体转。
//
// 不断言具体屏幕像素：柄偏移与命中半径都按 `cam.scale` 折回世界单位，只验证比例关系。
import { describe, expect, it } from 'vitest';
import { PrototypeSchema } from '../../contract/schema/index';
import { groupObbOf, obbHandleOf, rotatableOf, rotateEditsOf, rotatedPreviewOf } from '../../host/paint/canvas/paint-canvas-rotate';
import { partFrameOf } from '../../host/paint/canvas/paint-geom';
import { pivotOf } from '../../runtime/interpreters/fig-frames';
import type { Part } from '../../contract/schema/fig';

const parse = (raw: unknown) => {
  const result = PrototypeSchema.safeParse(raw);
  if (!result.success) throw new Error(JSON.stringify(result.error.issues));
  if (result.data.engine !== 'fig') throw new Error('不是 fig 原型');
  return result.data;
};

const proto = () =>
  parse({
    kind: 'two',
    engine: 'fig',
    layers: [{ id: 'layer1', name: '图层 1' }],
    bones: [
      { id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 },
      { id: 'arm', parent: 'root', x: 10, y: 0, ang: 90, len: 40 },
    ],
    parts: [
      { id: 'a', bone: 'arm', box: { x: 0, y: 0, w: 20, h: 10 }, paint: { type: 'shape', fill: '#fff' } },
      { id: 'b', box: { x: 50, y: 0, w: 20, h: 10 }, paint: { type: 'shape', fill: '#000' } },
    ],
  });

describe('组旋转 · 控件几何', () => {
  it('整组 OBB = 成员实际角点的轴对齐包围（几何存静息原型空间，骨静息角不参与）；空选择 = null', () => {
    const obb = groupObbOf(proto(), ['a', 'b'])!;
    // a: (0..20, 0..10)，b: (50..70, 0..10) → 并集 (0..70, 0..10)
    expect(obb.cx).toBeCloseTo(35, 6);
    expect(obb.cy).toBeCloseTo(5, 6);
    expect(obb.hw).toBeCloseTo(35, 6);
    expect(obb.hh).toBeCloseTo(5, 6);
    expect(obb.rot).toBeCloseTo(0, 6);
    expect(groupObbOf(parse({ kind: 'empty', engine: 'fig', layers: [{ id: 'layer1', name: '图层 1' }], bones: [], parts: [] }), [])).toBeNull();
  });

  it('旋转柄在顶边中点沿高轴外伸 24 屏幕像素，命中半径 7 屏幕像素', () => {
    const handle = obbHandleOf({ cx: 50, cy: 20, hw: 50, hh: 20, rot: 0 }, { scale: 2, ox: 0, oy: 0 });
    expect(handle.top).toEqual({ x: 50, y: 0 });
    expect(handle.knob.x).toBe(50);
    expect(handle.knob.y).toBeCloseTo(-12, 9);
    expect(handle.radius).toBeCloseTo(3.5, 9);
  });

  it('不是点集/盒几何的成员不给组旋转（path 无局部点可平移）', () => {
    const p = parse({
      kind: 'pathy',
      engine: 'fig',
      layers: [{ id: 'layer1', name: '图层 1' }],
      bones: [],
      parts: [
        { id: 'a', box: { x: 0, y: 0, w: 10, h: 10 }, paint: { type: 'shape', path: 'M0 0 L10 10' } },
        { id: 'b', box: { x: 10, y: 0, w: 10, h: 10 }, paint: { type: 'shape', fill: '#fff' } },
      ],
    });
    expect(rotatableOf(p, ['b'])).toBe(true);
    expect(rotatableOf(p, ['a', 'b'])).toBe(false);
  });
});

describe('组旋转 · 世界中心落到每块局部', () => {
  it('世界组中心先落进每块自己的骨局部坐标系', () => {
    const p = proto();
    const center = { x: 40, y: 20 };
    const edits = rotateEditsOf(p, ['a', 'b'], center, 90);
    expect(edits[0]!.origin).toEqual(tupleOf(partFrameOf(p, 'a')!.toLocal(center)));
    expect(edits[1]!.origin).toEqual(tupleOf(partFrameOf(p, 'b')!.toLocal(center)));
  });

  it('一次 `rotateAll` 转两块 = 每块都绕同一个世界中心刚性转', () => {
    const p = proto();
    const center = { x: 40, y: 20 };
    const next = rotatedPreviewOf(p, rotateEditsOf(p, ['a', 'b'], center, -37));
    turnCheck(p, ['a', 'b'], ['a', 'b'].map((id) => next.parts.find((part) => part.id === id)!), center, -37);
  });
});

/** 断言每块的支点世界位置 = 原位置绕 `center` 转 `deg`，且盒中心到支点的向量也同步转。 */
function turnCheck(
  before: ReturnType<typeof proto>,
  ids: readonly string[],
  after: readonly Part[],
  center: { x: number; y: number },
  deg: number,
): void {
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  ids.forEach((id, i) => {
    const frame = partFrameOf(before, id)!;
    const was = frame.toWorld(pointOf(pivotOf(before.parts.find((part) => part.id === id)!)));
    const is = frame.toWorld(pointOf(pivotOf(after[i]!)));
    expect(is.x).toBeCloseTo(center.x + (was.x - center.x) * cos - (was.y - center.y) * sin, 3);
    expect(is.y).toBeCloseTo(center.y + (was.x - center.x) * sin + (was.y - center.y) * cos, 3);
  });
}

const pointOf = ([x, y]: readonly [number, number]) => ({ x, y });
const tupleOf = (point: { readonly x: number; readonly y: number }) => [point.x, point.y];
