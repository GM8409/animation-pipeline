// B3b · 画布孤岛（arch-4 G7 / A7）：React 挂一次，之后再不回 React
//
// 一条边界：**这一层之后的代码不许读 store、不许 setState**。它只收 `render(t)` 的点名。
// 反过来，坞不许直接调 `island.render`——播放与 seek 由壳转一次手，否则"谁画的这一帧"
// 会有两个答案，A7 的 `renders === 0` 也就不成立了。
//
// `raster` 可注入（测试里喂记录器），不传就真的建 canvas——happy-dom 没有 2D context，
// 让测试去建 canvas 等于让它们全部 skip。
import type { Stage } from '@runtime/render.ts';
import type { FrameInfo } from '@contract/types.ts';
import { render as renderFrame, screenBoxOf } from '@runtime/render.ts';
import type { Raster } from '@contract/types.ts';
import { contextRaster } from '@components/canvas/raster2d.ts';
import { perf } from '@host/perf.ts';
import type { Viewport } from '@host/viewport.ts';
import { IDENTITY, unapplyPoint } from '@host/viewport.ts';
import { drawBackdrop } from '@paint/canvas/backdrop.ts';

export interface IslandOptions {
  readonly container: HTMLElement;
  readonly width: number;
  readonly height: number;
  readonly stage: Stage;
  /** 注入的绘制面（测试用）。不传则建 canvas。 */
  readonly raster?: Raster;
  /** 每画一帧回调一次：播放头直写、错误收集都挂在这里，不经过 React。 */
  readonly onFrame?: (t: number, frame: FrameInfo) => void;
}

export interface Island {
  readonly canvas: HTMLCanvasElement;
  /**
   * 画一帧。调用方负责只在需要时叫它（播放、seek、换文档）。
   * `only` 只影响像素（三态可见面）；`overlay` 在帧画完之后叠编辑器 UI（选中框），
   * **两者都不进 `frame`**，基线 hash 不受编辑器状态影响。
   */
  render(t: number, opts?: RenderOpts): FrameInfo;
  /** 当前帧的时刻。播放中它与 store 里的 `t` 不同，命中必须用这个。 */
  t(): number;
  /**
   * **画面上的那一帧**（`lastFrame`）。
   *
   * 骨命中必须用它：自己另算一帧（`frameAt(t, {edit})`）会与画面错开——
   * `?t=` 跳转后入场还没画到"编辑口径"的那一帧时，骨在画面上在这儿、命中算在那儿，
   * 同一个点一回中一回不中（B8d3 手测撞了六轮才定位）。
   */
  frame(): FrameInfo | null;
  /** 画布像素坐标 → 实例 id。命中不了返回 null。 */
  hit(x: number, y: number): string | null;
  /** 画布像素坐标 → 命中的全部实例（从上到下）。框选、Alt 穿透都用它。 */
  hitAll(x: number, y: number): string[];
  resize(width: number, height: number): void;
  destroy(): void;
}

export interface RenderOpts {
  /**
   * 编辑口径（D11）：`appear` / `type` / `morph` 等视为已完成——摆位时看见的是完整构图，
   * 不是"半透明、半句话、半尺寸"的中间帧。**只改这一帧的求值，不改基线**：
   * 基线永远 `edit: false`（R6）。
   */
  readonly edit?: boolean;
  readonly only?: ReadonlySet<string> | null;
  readonly overlay?: ((raster: Raster, frame: FrameInfo) => void) | null;
  /**
   * 编辑器视图（缩放 / 平移）。**只在这层乘一次**：`frame` 不变、`screenBoxOf` 不变，
   * 所以命中与浮层只要用同一个 view 就能对齐（见 `view.ts`）。
   */
  readonly view?: Viewport;
  /**
   * 实例整体压淡（骨架态用，B7c）：骨链要能压在半透明的部件上读出来。
   * 与 `only` / `view` 同级——**只改像素**，`frame.alpha` 与基线 hash 都不动。
   */
  readonly dim?: number;
}

/**
 * 一帧的像素：视图不是恒等时先按整块画布铺底，再在变换里画实例。
 *
 * 底色必须在变换**之外**铺——放在里面会被缩放，右下角露出来的是浏览器白，
 * 而不是工程底色（todo-5 验收 5）。
 */
function paintFrame(
  stage: Stage,
  raster: Raster,
  ctx: CanvasRenderingContext2D | null,
  width: number,
  height: number,
  t: number,
  opts: RenderOpts | undefined,
  view: Viewport,
): FrameInfo {
  const only = opts?.only ?? null;
  const dim = opts?.dim;
  const draw = (fill: string | undefined): FrameInfo =>
    renderFrame(stage, raster, t, {
      edit: opts?.edit ?? false,
      ...(only === null ? {} : { only }),
      ...(dim === undefined ? {} : { dim }),
      ...(fill === undefined ? {} : { fill }),
    });
  if (view.scale === 1 && view.ox === 0 && view.oy === 0) return draw(undefined);

  if (ctx !== null) {
    // 2026-12-17：剪辑画布沿用绘画台视口装饰（底色 + 网格 + 坐标轴）；输出框之外露出来的是网格。
    ctx.save();
    drawBackdrop(ctx, width, height, view, { grid: true, axes: true });
    ctx.restore();
  } else {
    const bg = stage.project.background;
    if (bg !== undefined) {
      raster.save();
      raster.rect(0, 0, width, height, bg);
      raster.restore();
    }
  }
  raster.save();
  raster.translate(view.ox, view.oy);
  raster.scale(view.scale);
  // 帧内仍铺工程底色（盖住网格，输出画面是实底）；工程没设底色就只留网格。
  const frame = draw(undefined);
  raster.restore();
  return frame;
}

export function createIsland(options: IslandOptions): Island {
  const { container, stage } = options;

  const canvas = document.createElement('canvas');
  canvas.width = options.width;
  canvas.height = options.height;
  container.appendChild(canvas);

  let raster = options.raster;
  let ctx: CanvasRenderingContext2D | null = null;
  if (raster === undefined) {
    ctx = canvas.getContext('2d');
    if (ctx === null) throw new Error('拿不到 2d context：画布尺寸或环境不对');
    raster = contextRaster(ctx);
  }

  let lastFrame: FrameInfo | null = null;
  // 命中要用"上一次画的那一帧"的 t；不从 `__perf` 里反读，那是给探针看的出口。
  let currentT = 0;
  let currentView: Viewport = IDENTITY;
  // 命中还要认"上一次画的那一帧的作用域"（B8c1）：画面上没画出来的实例不该被点中。
  let currentOnly: ReadonlySet<string> | null = null;

  const island: Island = {
    canvas,
    render(t, opts) {
      const view = opts?.view ?? currentView;
      currentView = view;
      currentOnly = opts?.only ?? null;
      const frame = paintFrame(stage, raster, ctx, canvas.width, canvas.height, t, opts, view);
      lastFrame = frame;
      currentT = t;
      perf().frames += 1;
      perf().lastT = t;
      perf().lastHash = frame.callHash;
      if (opts?.overlay != null) opts.overlay(raster as Raster, frame);
      options.onFrame?.(t, frame);
      return frame;
    },
    t: () => currentT,
    frame: () => lastFrame,
    hit(x, y) {
      return island.hitAll(x, y)[0] ?? null;
    },
    hitAll(x, y) {
      // 没有"当前帧"数据就不猜：先画一帧再命中，比返回 null 更容易发现"忘了 render"。
      const frame = lastFrame ?? island.render(0);
      // 视图的逆运算：世界盒先换到画布像素，再按 view 缩放，最后才和指针比。
      const local = unapplyPoint(x, y, currentView);
      const out: string[] = [];
      // 倒序 = 后画的在上面。B3 没有 z 次序（B8 才有），这里就是绘制顺序的逆。
      for (let index = frame.instances.length - 1; index >= 0; index -= 1) {
        const view = frame.instances[index];
        if (view === undefined) continue;
        // 透明的不抢点击，与 `pickAt` 同一条判据（R9 / B6a 撞红补上）：
        // 第一版只查盒子，t=0 时那张 alpha≈0 的卡片会被点中，而 pickAt 说点不中。
        if (view.alpha <= 0.01) continue;
        // 作用域外的不抢点击（B8c1）：骨架态只亮"有骨的实例"，`only` 之外的在画面上
        // 根本没画出来——点中一个看不见的东西，是最坏的一种"说不清改谁"。
        if (currentOnly !== null && !currentOnly.has(view.id)) continue;
        const box = screenBoxOf(stage, currentT, view.box, undefined, view.depth);
        if (local.x >= box.x && local.x <= box.x + box.w && local.y >= box.y && local.y <= box.y + box.h) out.push(view.id);
      }
      return out;
    },
    resize(width, height) {
      if (canvas.width === width && canvas.height === height) return;
      canvas.width = width;
      canvas.height = height;
      // 改尺寸会清空画布：立刻补一帧，否则窗口拖动时会闪一帧空白。
      if (lastFrame !== null) island.render(currentT);
    },
    destroy() {
      canvas.remove();
      lastFrame = null;
    },
  };

  return island;
}
