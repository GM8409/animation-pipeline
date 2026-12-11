// B4b · 摄像区自己的换算：世界视图、手柄命中、拖角缩放
//
// 三件都在这里断，组件只搬数：
//   1. `worldOf` 把"实例 ∪ 视口"装成一个看世界用的矩形（c 段的 `fit` 在这里第一次被用上）；
//   2. `handleAt` 决定一次 pointerdown 是"拖框"还是"拖角"，顺序固定（角优先）；
//   3. `resizeRect` 拖角时**对角固定**，宽度钳到 `min` 时也要保持对角不动。
import type { Box } from '../../contract/types.ts';
import { fit } from '../../runtime/fit.ts';
import round4 from '../../runtime/round.ts';

export type Handle = 'nw' | 'ne' | 'sw' | 'se' | 'move';

const snap = (rect: Box): Box => ({
  x: round4(rect.x),
  y: round4(rect.y),
  w: round4(rect.w),
  h: round4(rect.h),
});

/**
 * 看世界用的矩形：所有实例盒 + 当前视口，四周留 `ratio` 倍（世界单位）。
 * **不含 output**：输出比例由 `layoutOf` 的 letterbox 管，混进来就成了"改分辨率改构图"。
 *
 * 留白按"并集自身尺寸"算而不是"再调一次 worldOf"：后者要 world 才能算 pad，
 * 而 world 又要 pad——绕成一个圈，最后一定有人把其中一处写死成魔数。
 *
 * 默认 0.2 不是 0.05：留白太小，视口框就贴着画面边，"框外压暗"看起来像一条描边，
 * 蒙版等于没画（B4b 首张截图就是这么错的）。
 */
export function worldOf(boxes: readonly Box[], cam: Box, ratio = 0.2): Box {
  const base = fit([...boxes, cam], 0);
  const pad = Math.max(base.w, base.h) * ratio;
  return fit([base], pad);
}

/**
 * 一次 pointerdown 落在哪：四个角优先于"框内"。
 * `hit` 是角手柄的半边长（屏幕像素），太小会点不中，太大两角会抢。
 */
export function handleAt(point: { x: number; y: number }, box: Box, hit = 10): Handle | null {
  const near = (x: number, y: number): boolean =>
    Math.abs(point.x - x) <= hit && Math.abs(point.y - y) <= hit;
  const right = box.x + box.w;
  const bottom = box.y + box.h;

  if (near(box.x, box.y)) return 'nw';
  if (near(right, box.y)) return 'ne';
  if (near(box.x, bottom)) return 'sw';
  if (near(right, bottom)) return 'se';
  if (point.x >= box.x && point.x <= right && point.y >= box.y && point.y <= bottom) return 'move';
  return null;
}

/** 平移：整体挪，尺寸不动。 */
export function moveRect(rect: Box, dx: number, dy: number): Box {
  return snap({ x: rect.x + dx, y: rect.y + dy, w: rect.w, h: rect.h });
}

/** 拖角时的两条约束：最小尺寸（世界单位）、锁定宽高比。都不给就是自由缩放。 */
export interface ResizeOpts {
  readonly min?: number;
  /** 取景宽高比 `w/h`。给了就**只等比**：先自由算，再按"相对变化更大"的那一边反推另一边。 */
  readonly aspect?: number;
}

/**
 * 拖角：**对角固定**。`dx/dy` 是世界单位增量；钳到 `min` 时按下式反算被拖的那条边，
 * 保证"再怎么拖，对角那个点没动"。
 *
 * `aspect` 给了就等比：先按自由缩放算出 w/h，取相对变化更大的一边为准，另一边由 aspect 推，
 * 再按 handle 重新贴回对角。误差只来自一次除法，`toBeCloseTo(aspect, 9)` 能过。
 */
export function resizeRect(rect: Box, handle: Handle, dx: number, dy: number, opts: ResizeOpts = {}): Box {
  if (handle === 'move') return moveRect(rect, dx, dy);
  const min = opts.min ?? 1;
  const right = rect.x + rect.w;
  const bottom = rect.y + rect.h;

  let x = rect.x;
  let y = rect.y;
  let w = rect.w;
  let h = rect.h;

  if (handle === 'nw' || handle === 'sw') {
    x = Math.min(rect.x + dx, right - min);
    w = right - x;
  } else {
    w = Math.max(min, rect.w + dx);
  }

  if (handle === 'nw' || handle === 'ne') {
    y = Math.min(rect.y + dy, bottom - min);
    h = bottom - y;
  } else {
    h = Math.max(min, rect.h + dy);
  }

  const aspect = opts.aspect;
  if (aspect !== undefined && aspect > 0) {
    const changeW = Math.abs(w - rect.w) / rect.w;
    const changeH = Math.abs(h - rect.h) / rect.h;
    // 一次都没拖：原样返回。否则"选一个比例不是目标值的框、点一下"会把矩形硬掰成目标比例。
    if (changeW === 0 && changeH === 0) return snap(rect);
    if (changeW >= changeH) h = w / aspect;
    else w = h * aspect;
    w = Math.max(min, w);
    h = w / aspect;
    if (handle === 'nw' || handle === 'sw') x = right - w;
    if (handle === 'nw' || handle === 'ne') y = bottom - h;
  }

  return snap({ x, y, w, h });
}

/** 屏幕像素位移 → 世界位移。**唯一一处乘除**：组件里不许再除一次 `scale`。 */
export function worldDelta(px: number, scale: number): number {
  if (!(scale > 0)) throw new Error(`缩放必须为正：${scale}`);
  return px / scale;
}
