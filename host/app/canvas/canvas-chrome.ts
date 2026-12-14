// 静止态那一层"编辑器 chrome"的取数：选中框 + 框选带。
//
// 直接读 store 而不是读 props：指针回调只在挂载时绑一次，闭包里的 props 会旧。
// `at` 一定要用"这次要画的那个 t"：`island.render(t, chrome())` 里 `chrome()` 先求值，
// 此时 `island.t()` 还是上一帧的（B8d3 手测撞出来的）——画面画在旧 t、命中按新 t。
import type { Box } from '../../../contract/types.ts';
import type { Stage } from '../../../runtime/render.ts';
import { timelineStore } from '../state.ts';
import type { Island, RenderOpts } from './island.ts';
import { drawOverlay } from './overlay.ts';
import { dragPx, isDrag } from './drag.ts';
import type { DragState } from './drag.ts';
import type { Viewport } from '../../viewport.ts';

export interface ChromeSlots {
  readonly island: () => Island | null;
  readonly view: { current: Viewport };
  readonly drag: { current: DragState | null };
  readonly band: { current: Box | null };
  readonly stage: Stage;
}

export function makeChrome(slots: ChromeSlots): (wanted?: number) => RenderOpts {
  return (wanted?: number): RenderOpts => {
    const island = slots.island();
    const now = timelineStore.get();
    // `at` 一定要用"这次要画的那个 t"：`island.render(t, chrome())` 里 `chrome()` 先求值，
    // 此时 `island.t()` 还是上一帧的（B8d3 手测撞出来的）——画面画在旧 t、命中按新 t。
    const at = wanted ?? island?.t() ?? 0;
    const drag = slots.drag.current;
    const shift = drag !== null && isDrag(drag) ? dragPx(drag) : null;
    return {
      view: slots.view.current,
      overlay: (raster, painted) => {
        drawOverlay(raster, slots.stage, now.selection.shapes, painted, slots.band.current, shift, slots.view.current);
      },
    };
  };
}
