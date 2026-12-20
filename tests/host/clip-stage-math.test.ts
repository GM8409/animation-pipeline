// ClipStage 手势纯数值/命中换算：拖动阈值、镜头框热区、镜头平移缩放、卡片拉伸与视图平移。
import { describe, expect, it } from 'vitest';
import {
  cameraPanPose,
  cameraZoomPose,
  cardResizeOf,
  dragPassed,
  hitCameraFrameOf,
  viewPanOf,
  wheelZoomFactor,
} from '../../host/clip/clip-stage-math';

describe('dragPassed · 拖动阈值', () => {
  it('小于阈值不算拖动，等于/大于阈值才算（旧逻辑 < threshold 返回）', () => {
    expect(dragPassed(0, 0, 1.99, 0, 2)).toBe(false);
    expect(dragPassed(0, 0, 2, 0, 2)).toBe(true);
    expect(dragPassed(0, 0, 2, 2, 3)).toBe(false);
    expect(dragPassed(0, 0, 3, 0, 3)).toBe(true);
  });
});

describe('hitCameraFrameOf · 镜头框命中', () => {
  const rect = { x: 100, y: 100, w: 200, h: 100 };
  const base = { cameraFixed: false, visible: true, selected: false, hasPending: false, rect };

  it('镜头固定 / 未激活且未选中且无预览时不命中', () => {
    expect(hitCameraFrameOf({ ...base, cameraFixed: true, point: { x: 100, y: 150 } })).toBe(false);
    expect(
      hitCameraFrameOf({ ...base, visible: false, point: { x: 100, y: 150 } }),
    ).toBe(false);
    expect(
      hitCameraFrameOf({ ...base, visible: false, selected: true, point: { x: 150, y: 150 } }),
    ).toBe(true);
    expect(
      hitCameraFrameOf({ ...base, visible: false, hasPending: true, point: { x: 95, y: 150 } }),
    ).toBe(true);
  });

  it('外扩 8px 边框热区命中；框内只有已选中镜头才命中', () => {
    expect(hitCameraFrameOf({ ...base, point: { x: 100, y: 150 } })).toBe(true);
    expect(hitCameraFrameOf({ ...base, point: { x: 95, y: 150 } })).toBe(true);
    expect(hitCameraFrameOf({ ...base, point: { x: 91, y: 150 } })).toBe(false);
    expect(hitCameraFrameOf({ ...base, point: { x: 150, y: 150 } })).toBe(false);
    expect(hitCameraFrameOf({ ...base, selected: true, point: { x: 150, y: 150 } })).toBe(true);
  });

  it('取景框小于 16px 时内侧为空，框内也算边框热区（旧边界保留）', () => {
    const tiny = { x: 100, y: 100, w: 10, h: 10 };
    expect(
      hitCameraFrameOf({ ...base, rect: tiny, point: { x: 105, y: 105 } }),
    ).toBe(true);
  });
});

describe('cameraPanPose · 拖镜头', () => {
  const startPose = { cx: 100, cy: 50, zoom: 1.5 };

  it('pan-fixed 反向移动镜头；frame-move 同向移动镜头，位移按 view.scale 换算', () => {
    expect(
      cameraPanPose({ mode: 'pan-fixed', startPose, dx: 40, dy: -20, viewScale: 2 }),
    ).toEqual({ cx: 80, cy: 60, zoom: 1.5 });
    expect(
      cameraPanPose({ mode: 'frame-move', startPose, dx: 40, dy: -20, viewScale: 2 }),
    ).toEqual({ cx: 120, cy: 40, zoom: 1.5 });
  });

  it('镜头缩放按 runtime/camera 的上下限夹紧', () => {
    expect(
      cameraPanPose({
        mode: 'frame-move',
        startPose: { cx: 0, cy: 0, zoom: 999 },
        dx: 0,
        dy: 0,
        viewScale: 1,
      }).zoom,
    ).toBe(40);
    expect(
      cameraPanPose({
        mode: 'frame-move',
        startPose: { cx: 0, cy: 0, zoom: 0 },
        dx: 0,
        dy: 0,
        viewScale: 1,
      }).zoom,
    ).toBe(0.05);
  });
});

describe('wheelZoomFactor / cameraZoomPose · 镜头滚轮缩放', () => {
  it('滚轮因子：deltaY=0 为 1，向下滚缩小、向上滚放大', () => {
    expect(wheelZoomFactor(0)).toBe(1);
    expect(wheelZoomFactor(100)).toBeLessThan(1);
    expect(wheelZoomFactor(-100)).toBeGreaterThan(1);
    expect(wheelZoomFactor(-100)).toBeCloseTo(Math.exp(0.15), 12);
  });

  const frame = { x: 50, y: 25, w: 200, h: 100 };
  const view = { scale: 0.5, ox: 10, oy: 20 };
  const pose = { cx: 100, cy: 50, zoom: 1 };

  it('缩放时固定取景框中心与指针下世界点不动（指针在框中心）', () => {
    expect(
      cameraZoomPose({ pose, factor: 2, point: { x: 150, y: 75 }, frame, view, outW: 1000 }),
    ).toEqual({ cx: 280, cy: 110, zoom: 2 });
  });

  it('指针偏离框中心时按新比例换算机位中心', () => {
    const next = cameraZoomPose({
      pose,
      factor: 2,
      point: { x: 200, y: 75 },
      frame,
      view,
      outW: 1000,
    });
    // 指针下世界点 = toWorld({200,75}, view) = (380,110)；新 scale = 200*2/1000 = 0.4
    expect(next.cx).toBeCloseTo(380 - (200 - 150) / 0.4, 9);
    expect(next.cy).toBeCloseTo(110, 9);
    expect(next.zoom).toBe(2);
  });

  it('缩放值夹在镜头上下限内', () => {
    expect(
      cameraZoomPose({ pose, factor: 999, point: { x: 150, y: 75 }, frame, view, outW: 1000 }).zoom,
    ).toBe(40);
    expect(
      cameraZoomPose({ pose, factor: 0.0001, point: { x: 150, y: 75 }, frame, view, outW: 1000 }).zoom,
    ).toBe(0.05);
  });
});

describe('cardResizeOf · 卡片四角自由拉伸', () => {
  const basePose = { x: 10, y: 20, rot: 0, scale: 1 };
  const startCard = { width: 100, height: 50 };

  it('有关键帧实例只改宽高，按角方向增量伸缩，最小 4', () => {
    expect(
      cardResizeOf({
        staticPlacement: false,
        corner: 2,
        localNow: { x: 20, y: 10 },
        fromLocal: { x: 0, y: 0 },
        startCard,
        basePose,
      }),
    ).toEqual({ width: 120, height: 60, x: 10, y: 20 });
    expect(
      cardResizeOf({
        staticPlacement: false,
        corner: 0,
        localNow: { x: -30, y: 20 },
        fromLocal: { x: 0, y: 0 },
        startCard,
        basePose,
      }),
    ).toEqual({ width: 130, height: 30, x: 10, y: 20 });
    expect(
      cardResizeOf({
        staticPlacement: false,
        corner: 2,
        localNow: { x: -500, y: -500 },
        fromLocal: { x: 0, y: 0 },
        startCard,
        basePose,
      }),
    ).toEqual({ width: 4, height: 4, x: 10, y: 20 });
  });

  it('静态实例钉住对角：只拖右下角时保持左上角不动（中心补偿）', () => {
    expect(
      cardResizeOf({
        staticPlacement: true,
        corner: 2,
        localNow: { x: 50, y: 25 },
        fromLocal: { x: 0, y: 0 },
        startCard,
        basePose,
      }),
    ).toEqual({ width: 100, height: 50, x: 10, y: 20 });
  });

  it('静态实例旋转 + 缩放时中心补偿跟着变换（保留旧转向公式）', () => {
    const next = cardResizeOf({
      staticPlacement: true,
      corner: 2,
      localNow: { x: 80, y: 40 },
      fromLocal: { x: 0, y: 0 },
      startCard,
      basePose: { x: 100, y: 200, rot: 90, scale: 2 },
    });
    // ox=-50, oy=-25；width=130,height=65；centerLocal=(15,7.5)
    // turnVec(30,15,90)=(-15,30)
    expect(next.width).toBe(130);
    expect(next.height).toBe(65);
    expect(next.x).toBe(85);
    expect(next.y).toBe(230);
  });

  it('越界角序号回退到 [1,1]（右下方向），静态实例最小 4', () => {
    expect(
      cardResizeOf({
        staticPlacement: false,
        corner: 99,
        localNow: { x: 10, y: 10 },
        fromLocal: { x: 0, y: 0 },
        startCard,
        basePose,
      }),
    ).toEqual({ width: 110, height: 60, x: 10, y: 20 });
    const clamped = cardResizeOf({
      staticPlacement: true,
      corner: 2,
      localNow: { x: -500, y: -500 },
      fromLocal: { x: 0, y: 0 },
      startCard,
      basePose,
    });
    expect(clamped.width).toBe(4);
    expect(clamped.height).toBe(4);
    // width=4 => edgeX=ox+4=-46 => centerLocalX=(-50-46)/2=-48 => x=10-48=-38
    // height=4 => edgeY=oy+4=-21 => centerLocalY=(-25-21)/2=-23 => y=20-23=-3
    expect(clamped.x).toBe(-38);
    expect(clamped.y).toBe(-3);
  });
});

describe('viewPanOf · 普通视图平移', () => {
  it('只加画幅原点偏移，缩放不变', () => {
    expect(viewPanOf({ scale: 2, ox: 10, oy: 20 }, 5, -3)).toEqual({ scale: 2, ox: 15, oy: 17 });
  });
});