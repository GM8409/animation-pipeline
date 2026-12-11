// B7b · 画布视图：缩放/平移/适配是纯函数，先在这里钉死它们的代数性质
//
// 三条不能错的性质：
//   1. 以指针为锚缩放 → 指针下面那个像素不动（否则滚一下画面就飞）；
//   2. `applyView` / `unapplyPoint` 互逆（命中与浮层共用同一条链）；
//   3. `fitTo` 不放大超过 1（小输出放大只会糊），且居中。
import { describe, expect, it } from 'vitest';
import { IDENTITY, MAX_SCALE, MIN_SCALE, applyView, fitTo, panBy, unapplyPoint, zoomAt } from '../../host/app/canvas/view';

const box = { x: 100, y: 50, w: 200, h: 100 };

describe('applyView / unapplyPoint', () => {
  it('恒等原样返回', () => {
    expect(applyView(box, IDENTITY)).toEqual(box);
    expect(unapplyPoint(10, 20, IDENTITY)).toEqual({ x: 10, y: 20 });
  });

  it('缩放乘尺寸和平移都各乘一次', () => {
    expect(applyView(box, { scale: 2, ox: 10, oy: -4 })).toEqual({ x: 210, y: 96, w: 400, h: 200 });
  });

  it('互逆：盒左上角先变过去再变回来，误差是浮点级', () => {
    const view = { scale: 1.75, ox: -33, oy: 12 };
    const moved = applyView(box, view);
    const back = unapplyPoint(moved.x, moved.y, view);
    expect(back.x).toBeCloseTo(box.x, 6);
    expect(back.y).toBeCloseTo(box.y, 6);
  });
});

describe('zoomAt · 指针为锚', () => {
  it('放大之后，指针下的那个点还在原处', () => {
    const view = { scale: 1, ox: 0, oy: 0 };
    const before = unapplyPoint(300, 200, view);
    const zoomed = zoomAt(view, 1.5, 300, 200);
    const after = unapplyPoint(300, 200, zoomed);
    expect(after.x).toBeCloseTo(before.x, 6);
    expect(after.y).toBeCloseTo(before.y, 6);
    expect(zoomed.scale).toBeCloseTo(1.5, 6);
  });

  it('带偏移的视图也一样（先平移过再缩放）', () => {
    const view = { scale: 2, ox: -80, oy: 40 };
    const before = unapplyPoint(120, 240, view);
    const after = unapplyPoint(120, 240, zoomAt(view, 0.5, 120, 240));
    expect(after.x).toBeCloseTo(before.x, 6);
    expect(after.y).toBeCloseTo(before.y, 6);
  });

  it('夹在上下限之间：一直放大就停在 MAX，不会变成 0 或 Infinity', () => {
    let view = IDENTITY;
    for (let i = 0; i < 60; i += 1) view = zoomAt(view, 2, 0, 0);
    expect(view.scale).toBeCloseTo(MAX_SCALE, 6);
    for (let i = 0; i < 120; i += 1) view = zoomAt(view, 0.5, 0, 0);
    expect(view.scale).toBeCloseTo(MIN_SCALE, 6);
  });
});

describe('panBy / fitTo', () => {
  it('平移只动偏移，不动缩放', () => {
    expect(panBy({ scale: 0.5, ox: 1, oy: 2 }, 10, -4)).toEqual({ scale: 0.5, ox: 11, oy: -2 });
    expect(panBy(IDENTITY, 0, 0)).toBe(IDENTITY);
  });

  it('大输出适配：留边、居中、比例取较小的那一维', () => {
    const view = fitTo(800, 600, 1920, 1080, 16);
    expect(view.scale).toBeCloseTo((800 - 32) / 1920, 6);
    expect(view.ox).toBeCloseTo((800 - 1920 * view.scale) / 2, 6);
    expect(view.oy).toBeCloseTo((600 - 1080 * view.scale) / 2, 6);
  });

  it('小输出适配：不放大超过 1（放大只会糊）', () => {
    expect(fitTo(4000, 4000, 320, 200).scale).toBe(1);
  });

  it('尺寸非法时不猜：返回恒等', () => {
    expect(fitTo(0, 600, 1920, 1080)).toBe(IDENTITY);
    expect(fitTo(800, 600, 0, 0)).toBe(IDENTITY);
  });
});
