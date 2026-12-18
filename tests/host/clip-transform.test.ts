// 画布直接变换：手柄几何 / 命中，以及移动 / 等比缩放 / 旋转的数值换算。
import { describe, expect, it } from 'vitest';
import {
  HANDLE_HIT_PX,
  ROTATE_STEM_PX,
  applyTransformDrag,
  handlesOf,
  pickTransformHandle,
} from '../../host/clip/clip-transform';

const box = { x: 0, y: 0, w: 320, h: 200 };
const center = { x: 160, y: 100 };
const view = { scale: 1, ox: 0, oy: 0 };
const start = { x: 960, y: 540, rot: 0, scale: 1 };

describe('handlesOf · 手柄几何', () => {
  it('不旋转时：四角就是包围盒屏幕四角，旋转手柄在顶边中点正上方 24px', () => {
    const geo = handlesOf(box, start, center, view);
    expect(geo.corners).toEqual([
      { x: 800, y: 440 },
      { x: 1120, y: 440 },
      { x: 1120, y: 640 },
      { x: 800, y: 640 },
    ]);
    expect(geo.topMid).toEqual({ x: 960, y: 440 });
    expect(geo.rotate.x).toBeCloseTo(960, 9);
    expect(geo.rotate.y).toBeCloseTo(440 - ROTATE_STEM_PX, 9);
  });

  it('旋转 90°：顶边跟到右侧，旋转手柄仍沿「中心→顶边中点」方向偏 24px', () => {
    const geo = handlesOf(box, { ...start, rot: 90 }, center, view);
    expect(geo.topMid.x).toBeCloseTo(1060, 9);
    expect(geo.topMid.y).toBeCloseTo(540, 9);
    expect(geo.rotate.x).toBeCloseTo(1060 + ROTATE_STEM_PX, 9);
    expect(geo.rotate.y).toBeCloseTo(540, 9);
  });

  it('画布缩放 / 平移后手柄位置跟着变，旋转手柄偏移量仍是屏幕 24px', () => {
    const geo = handlesOf(box, start, center, { scale: 0.5, ox: 10, oy: 20 });
    const tl = geo.corners[0]!;
    expect(tl.x).toBeCloseTo(10 + 800 * 0.5, 9);
    expect(tl.y).toBeCloseTo(20 + 440 * 0.5, 9);
    const d = Math.hypot(geo.rotate.x - geo.topMid.x, geo.rotate.y - geo.topMid.y);
    expect(d).toBeCloseTo(ROTATE_STEM_PX, 9);
  });
});

describe('pickTransformHandle · 命中', () => {
  const geo = handlesOf(box, start, center, view);

  it('半径内在圆点上 = rotate，在角上 = scale + 角序号；半径外 = null', () => {
    expect(pickTransformHandle({ x: geo.rotate.x, y: geo.rotate.y + 3 }, geo)).toEqual({ kind: 'rotate' });
    expect(pickTransformHandle({ x: 1120 + 4, y: 640 - 4 }, geo)).toEqual({ kind: 'scale', corner: 2 });
    expect(pickTransformHandle({ x: 960, y: 540 }, geo)).toBeNull();
    expect(pickTransformHandle({ x: 1120 + HANDLE_HIT_PX + 2, y: 640 }, geo)).toBeNull();
  });

  it('两个手柄都在半径内时取更近的那个', () => {
    const nearCorner = { x: geo.corners[0]!.x + 1, y: geo.corners[0]!.y + 1 };
    expect(pickTransformHandle(nearCorner, geo)).toEqual({ kind: 'scale', corner: 0 });
  });
});

describe('applyTransformDrag · 移动', () => {
  it('世界位移加到 x/y 上；Shift 锁轴只走位移大的那根轴', () => {
    const moved = applyTransformDrag(start, 'move', {
      center: { x: 960, y: 540 },
      from: { x: 10, y: 20 },
      to: { x: 30, y: 25 },
    });
    expect(moved).toEqual({ x: 980, y: 545 });
    expect(
      applyTransformDrag(start, 'move', {
        center: { x: 960, y: 540 },
        from: { x: 10, y: 20 },
        to: { x: 30, y: 25 },
        axisLock: true,
      }),
    ).toEqual({ x: 980, y: 540 });
    expect(
      applyTransformDrag(start, 'move', {
        center: { x: 960, y: 540 },
        from: { x: 10, y: 20 },
        to: { x: 14, y: 45 },
        axisLock: true,
      }),
    ).toEqual({ x: 960, y: 565 });
  });
});

describe('applyTransformDrag · 等比缩放（绕中心）', () => {
  it('指针离中心距离翻倍 = scale 翻倍；只改 scale 通道', () => {
    const scaled = applyTransformDrag(
      { ...start, scale: 1.5 },
      'scale',
      { center: { x: 100, y: 100 }, from: { x: 110, y: 100 }, to: { x: 120, y: 100 } },
    );
    expect(scaled).toEqual({ scale: 3 });
  });

  it('往中心收被夹在最小 scale 0.01；起点在中心上不炸', () => {
    expect(
      applyTransformDrag(start, 'scale', {
        center: { x: 100, y: 100 },
        from: { x: 110, y: 100 },
        to: { x: 100, y: 100 },
      }),
    ).toEqual({ scale: 0.01 });
    expect(
      applyTransformDrag(start, 'scale', {
        center: { x: 100, y: 100 },
        from: { x: 100, y: 100 },
        to: { x: 150, y: 100 },
      }),
    ).toEqual({ scale: 1 });
  });
});

describe('applyTransformDrag · 旋转（绕中心）', () => {
  it('屏幕 y 向下顺时针为正：指针从右侧转到下方 = +90°', () => {
    expect(
      applyTransformDrag(start, 'rotate', {
        center: { x: 0, y: 0 },
        from: { x: 10, y: 0 },
        to: { x: 0, y: 10 },
      }),
    ).toEqual({ rot: 90 });
  });

  it('Shift 吸附 15° 的整数倍；结果归一化到 [-180, 180)', () => {
    const rad = (20 * Math.PI) / 180;
    expect(
      applyTransformDrag(start, 'rotate', {
        center: { x: 0, y: 0 },
        from: { x: 10, y: 0 },
        to: { x: 10 * Math.cos(rad), y: 10 * Math.sin(rad) },
        snap: true,
      }),
    ).toEqual({ rot: 15 });
    expect(
      applyTransformDrag({ ...start, rot: 170 }, 'rotate', {
        center: { x: 0, y: 0 },
        from: { x: 10, y: 0 },
        to: { x: 10 * Math.cos(rad), y: 10 * Math.sin(rad) },
      }),
    ).toEqual({ rot: -170 });
  });
});