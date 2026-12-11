// B1c · 取景：world → screen（letterbox，arch-3 F2 / F4）
//
// B1 只做"单矩形直接返回"，多个 key 的推拉摇是 B4（`runtime/cam.ts` 现在还是占位）。
// 这里只回答一个问题：世界里的一个盒子，落在画布的哪几个像素上。
//
// 一个不变量：`scale` 只有一个来源。输出宽高比与取景宽高比不一致时，多余的部分留黑，
// 不拉伸——拉伸会让"同一份数据在两个屏幕比例下画得不一样"，那正是取景要解决的问题。
import type { Box } from '../contract/types.ts';

export interface Layout {
  /** 世界单位 → 画布像素。 */
  readonly scale: number;
  /** 取景矩形左上角在画布上的像素位置（letterbox 的偏移）。 */
  readonly x: number;
  readonly y: number;
  readonly out: { readonly w: number; readonly h: number };
}

export function layoutOf(camRect: Box, output: { readonly w: number; readonly h: number }): Layout {
  if (camRect.w <= 0 || camRect.h <= 0) {
    throw new Error(`取景矩形的宽高必须为正：${camRect.w}×${camRect.h}`);
  }
  if (output.w <= 0 || output.h <= 0) {
    throw new Error(`输出尺寸必须为正：${output.w}×${output.h}`);
  }
  const scale = Math.min(output.w / camRect.w, output.h / camRect.h);
  const x = (output.w - camRect.w * scale) / 2;
  const y = (output.h - camRect.h * scale) / 2;
  return { scale, x, y, out: { w: output.w, h: output.h } };
}

/** 世界盒 → 画布盒。第四位小数的处理归调用方（render 统一过 `round4`）。 */
export function toScreen(box: Box, camRect: Box, layout: Layout): Box {
  return {
    x: layout.x + (box.x - camRect.x) * layout.scale,
    y: layout.y + (box.y - camRect.y) * layout.scale,
    w: box.w * layout.scale,
    h: box.h * layout.scale,
  };
}

/**
 * 视差取景（arch-3 F2 第 4 条 / `docs/refs/draw-facts.md` R5）：一个实例按自己的 `depth` 跟镜头走。
 *
 * `depth = 0` 停在 `base`（这一段的起始取景），`depth = 1` 完全跟随 `cam`，中间逐分量线性。
 * 用"取景插值"而不是 draw 的 `z = 1 + (zoom−1)*depth`：
 *   · 两端完全一致（depth=1 就是标准换算，depth=0 就是不缩放、不平移）；
 *   · 一个换算出口——`toScreen` 一行不改，少一条需要各自证明的公式；
 *   · 缩放与位移在同一个数里，不会出现"位置跟了、大小没跟"的中间态。
 */
export function parallaxCam(base: Box, cam: Box, depth: number): Box {
  if (!(depth >= 0 && depth <= 1)) {
    throw new Error(`depth 必须在 [0, 1] 内：${depth}`);
  }
  if (depth === 1) return cam;
  if (depth === 0) return base;
  const mix = (a: number, b: number): number => a + (b - a) * depth;
  return {
    x: mix(base.x, cam.x),
    y: mix(base.y, cam.y),
    w: mix(base.w, cam.w),
    h: mix(base.h, cam.h),
  };
}
