// B3b · 画布孤岛（arch-4 G7 / A7）：React 挂一次，之后再不回 React
//
// 一条边界：**这一层之后的代码不许读 store、不许 setState**。它只收 `render(t)` 的点名。
// 反过来，坞不许直接调 `island.render`——播放与 seek 由壳转一次手，否则"谁画的这一帧"
// 会有两个答案，A7 的 `renders === 0` 也就不成立了。
//
// `raster` 可注入（测试里喂记录器），不传就真的建 canvas——happy-dom 没有 2D context，
// 让测试去建 canvas 等于让它们全部 skip。
import type { Stage } from '../../../runtime/render.ts';
import type { FrameInfo } from '../../../contract/types.ts';
import { render as renderFrame, screenBoxOf } from '../../../runtime/render.ts';
import type { Raster } from '../../../contract/types.ts';
import { contextRaster } from '../../components/canvas/raster2d.ts';
import { perf } from '../../perf.ts';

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
}

export function createIsland(options: IslandOptions): Island {
  const { container, stage } = options;

  const canvas = document.createElement('canvas');
  canvas.width = options.width;
  canvas.height = options.height;
  container.appendChild(canvas);

  let raster = options.raster;
  if (raster === undefined) {
    const ctx = canvas.getContext('2d');
    if (ctx === null) throw new Error('拿不到 2d context：画布尺寸或环境不对');
    raster = contextRaster(ctx);
  }

  let lastFrame: FrameInfo | null = null;
  // 命中要用"上一次画的那一帧"的 t；不从 `__perf` 里反读，那是给探针看的出口。
  let currentT = 0;

  const island: Island = {
    canvas,
    render(t, opts) {
      const only = opts?.only ?? null;
      const frame = renderFrame(stage, raster as Raster, t, {
        edit: opts?.edit ?? false,
        ...(only === null ? {} : { only }),
      });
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
    hit(x, y) {
      return island.hitAll(x, y)[0] ?? null;
    },
    hitAll(x, y) {
      // 没有"当前帧"数据就不猜：先画一帧再命中，比返回 null 更容易发现"忘了 render"。
      const frame = lastFrame ?? island.render(0);
      const out: string[] = [];
      // 倒序 = 后画的在上面。B3 没有 z 次序（B8 才有），这里就是绘制顺序的逆。
      for (let index = frame.instances.length - 1; index >= 0; index -= 1) {
        const view = frame.instances[index];
        if (view === undefined) continue;
        // 透明的不抢点击，与 `pickAt` 同一条判据（R9 / B6a 撞红补上）：
        // 第一版只查盒子，t=0 时那张 alpha≈0 的卡片会被点中，而 pickAt 说点不中。
        if (view.alpha <= 0.01) continue;
        const box = screenBoxOf(stage, currentT, view.box, undefined, view.depth);
        if (x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h) out.push(view.id);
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
