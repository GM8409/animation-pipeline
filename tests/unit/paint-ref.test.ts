// M3-09 参考图的换算（纯函数）：定标要能"验算"，不靠截图猜位置。
import { describe, expect, it } from 'vitest';
import { calFromClicks, imagePxOf, imageToScreen, nextCalStep, refFitRect, refWorldRect } from '../../host/paint/canvas/paint-ref.ts';

const cam = { scale: 2, ox: 100, oy: 50 };
const size = { iw: 400, ih: 600, width: 800, height: 836 };

describe('refFitRect', () => {
  it('按 86% 居中，且不超出任何一边', () => {
    const fit = refFitRect(400, 600, 800, 836);
    expect(fit.s).toBeCloseTo(Math.min(800 * 0.86 / 400, 836 * 0.86 / 600), 6);
    expect(fit.x + (400 * fit.s) / 2).toBeCloseTo(400, 6);
    expect(fit.y + (600 * fit.s) / 2).toBeCloseTo(418, 6);
  });

  it('空图不除以 0', () => {
    const fit = refFitRect(0, 0, 800, 836);
    expect(Number.isFinite(fit.s)).toBe(true);
  });
});

describe('calFromClicks', () => {
  it('身高对齐素材包围盒高，脚底贴底边、中线贴中线', () => {
    const bbox = { x: -100, y: -50, w: 200, h: 100 };
    const out = calFromClicks(bbox, { top: 100, bottom: 560, center: 220 });
    expect(out).not.toBeNull();
    expect(out!.scale).toBeCloseTo(100 / 460, 9);
    // 中线点 → 包围盒中线
    expect((220 - out!.x0) * out!.scale).toBeCloseTo(0, 9);
    // 脚底点 → 包围盒底边
    expect((560 - out!.y0) * out!.scale).toBeCloseTo(50, 9);
  });

  it('没有部件时退 1:1，头顶落世界原点', () => {
    const out = calFromClicks(null, { top: 100, bottom: 560, center: 220 });
    expect(out).toEqual({ scale: 1, x0: 220, y0: 100 });
  });

  it('身高不足 10 px 判失败（draw applyCal 同口径）', () => {
    expect(calFromClicks({ x: 0, y: 0, w: 10, h: 10 }, { top: 100, bottom: 105, center: 10 })).toBeNull();
  });

  it('上下点反着点也认（取 min/max）', () => {
    const out = calFromClicks({ x: 0, y: 0, w: 100, h: 200 }, { top: 560, bottom: 100, center: 50 });
    expect(out!.scale).toBeCloseTo(200 / 460, 9);
  });
});

describe('nextCalStep', () => {
  const start = { step: 'top' as const, top: null, bottom: null, center: null };

  it('三点依次推进，第三点交回 done', () => {
    const a = nextCalStep(start, { x: 200, y: 100 });
    expect(a.cal).toMatchObject({ step: 'bottom', top: 100 });
    const b = nextCalStep(a.cal!, { x: 210, y: 560 });
    expect(b.cal).toMatchObject({ step: 'center', bottom: 560 });
    const c = nextCalStep(b.cal!, { x: 205, y: 400 });
    expect(c.cal).toBeNull();
    expect(c.done).toEqual({ top: 100, bottom: 560, center: 205 });
  });

  it('脚底离头顶不到 8 px：拒绝但停在第二步', () => {
    const a = nextCalStep(start, { x: 200, y: 100 });
    const b = nextCalStep(a.cal!, { x: 200, y: 105 });
    expect(b.rejected).toBe(true);
    expect(b.done).toBeNull();
    expect(b.cal).toMatchObject({ step: 'bottom', top: 100 });
  });
});

describe('定标映射', () => {
  const ref = { url: 'media/ref/a.png', calibrated: true, scale: 0.5, x0: 40, y0: 100 };

  it('世界矩形按 x0/y0/scale 落位', () => {
    expect(refWorldRect(ref, 400, 600)).toEqual({ x: -20, y: -50, w: 200, h: 300 });
  });

  it('imageToScreen 与 imagePxOf 互逆（定标态）', () => {
    const image = { x: 123, y: 456 };
    const screen = imageToScreen(ref, cam, size, image);
    // screen 是画布像素；反算要先从屏幕退回世界
    const world = { x: (screen.x - cam.ox) / cam.scale, y: (screen.y - cam.oy) / cam.scale };
    const back = imagePxOf(ref, cam, size, world);
    expect(back.x).toBeCloseTo(image.x, 9);
    expect(back.y).toBeCloseTo(image.y, 9);
  });

  it('未定标时走 86% 预览矩形，互逆同样成立', () => {
    const image = { x: 50, y: 500 };
    const screen = imageToScreen(null, cam, size, image);
    const world = { x: (screen.x - cam.ox) / cam.scale, y: (screen.y - cam.oy) / cam.scale };
    const back = imagePxOf(null, cam, size, world);
    expect(back.x).toBeCloseTo(image.x, 9);
    expect(back.y).toBeCloseTo(image.y, 9);
  });
});
