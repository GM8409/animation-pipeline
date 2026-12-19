// 参考图层几何与映射：虚线框归一 / 拖角缩放 / 手柄命中 / 世界→原图像素（供纹理提取）。
import { describe, expect, it } from 'vitest';
import { inRefBox, moveRefBox, refBoxFromPoints, refCornerAt, refLayerImagePx, resizeRefBox } from '../../host/paint/canvas/paint-ref.ts';
import { refLayerTextureSource } from '../../host/paint/ops/paint-ref-texture.ts';

const BOX = { x: 100, y: 50, w: 200, h: 100 };

describe('ref layer box geometry', () => {
  it('两点任意方向拖出的框自动归一左上 / 右下', () => {
    expect(refBoxFromPoints({ x: 30, y: 40 }, { x: 10, y: 10 })).toEqual({ x: 10, y: 10, w: 20, h: 30 });
    expect(refBoxFromPoints({ x: 10, y: 10 }, { x: 10, y: 10 })).toEqual({ x: 10, y: 10, w: 0, h: 0 });
  });

  it('平移只改 x / y，尺寸不动', () => {
    expect(moveRefBox(BOX, 12, -8)).toEqual({ x: 112, y: 42, w: 200, h: 100 });
  });

  it('拖角缩放：对角固定；越过对角时保底 min 不翻负', () => {
    expect(resizeRefBox(BOX, 'se', { x: 340, y: 180 }, 2)).toEqual({ x: 100, y: 50, w: 240, h: 130 });
    expect(resizeRefBox(BOX, 'nw', { x: 80, y: 40 }, 2)).toEqual({ x: 80, y: 40, w: 220, h: 110 });
    const clamped = resizeRefBox(BOX, 'se', { x: 0, y: 0 }, 5);
    expect(clamped).toEqual({ x: 100, y: 50, w: 5, h: 5 });
  });

  it('手柄命中按最近角；框内 / 边缘 pad 判定', () => {
    expect(refCornerAt(BOX, { x: 102, y: 52 }, 10)).toBe('nw');
    expect(refCornerAt(BOX, { x: 298, y: 152 }, 10)).toBe('se');
    expect(refCornerAt(BOX, { x: 200, y: 100 }, 10)).toBeNull();
    expect(inRefBox(BOX, { x: 200, y: 100 }, 0)).toBe(true);
    expect(inRefBox(BOX, { x: 305, y: 100 }, 6)).toBe(true);
    expect(inRefBox(BOX, { x: 305, y: 100 }, 0)).toBe(false);
  });
});

describe('ref layer image mapping', () => {
  const ref = { src: 'media/ref/a.png', w: 400, h: 200, box: { x: 100, y: 50, w: 200, h: 100 } };

  it('整张图按框拉伸：框四角对应原图四角', () => {
    expect(refLayerImagePx(ref, { x: 100, y: 50 })).toEqual({ x: 0, y: 0 });
    expect(refLayerImagePx(ref, { x: 300, y: 150 })).toEqual({ x: 400, y: 200 });
    expect(refLayerImagePx(ref, { x: 200, y: 100 })).toEqual({ x: 200, y: 100 });
  });

  it('crop 只映射原图子区（像素偏移 + 缩放）', () => {
    const cropped = { ...ref, box: { x: 0, y: 0, w: 100, h: 100 }, crop: { x: 50, y: 20, w: 200, h: 100 } };
    expect(refLayerImagePx(cropped, { x: 0, y: 0 })).toEqual({ x: 50, y: 20 });
    expect(refLayerImagePx(cropped, { x: 100, y: 100 })).toEqual({ x: 250, y: 120 });
  });

  it('refLayerTextureSource：纹理源携带原图尺寸并按 box 映射', () => {
    const source = refLayerTextureSource(ref, null);
    expect(source.w).toBe(400);
    expect(source.h).toBe(200);
    expect(source.img).toBeNull();
    expect(source.map({ x: 200, y: 100 }, { cam: { scale: 1, ox: 0, oy: 0 }, width: 800, height: 600 })).toEqual({ x: 200, y: 100 });
  });
});