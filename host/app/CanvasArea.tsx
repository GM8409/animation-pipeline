// B3b / B6a / B6b · 剪辑页画布：挂一次孤岛，之后播放/命中都不经过 React 的渲染
//
// 三条纪律破了任何一条，`__perf.renders === 0` 就再也测不出来：
//   1. 播放时**不写 store**（`t` 写进去 = 每个订阅者都重渲染）；
//   2. 命中用 `island.t()` 而不是 store 里的 `t`（播放中两者不同）；
//   3. 画布内部分辨率固定为工程输出尺寸，坞开合只改 CSS 显示尺寸。
//
// 2026-12-13：剪辑页不再画骨、不再拖骨、不再按骨架态收窄可见面。画布只做
// “素材实例的选中框 + 拖实例 + 框选 + 缩放/平移”。
//
// 2026-12-14 拆块：会话件（refs/订阅/接线/三个 effect）搬 `hooks/useCanvasArea.ts`；
// chrome 取数搬 `canvas/canvas-chrome.ts`，滚轮/适配搬 `canvas/canvas-viewport.ts`，
// 挂孤岛搬 `hooks/useCanvasIsland.ts`，播放时钟搬 `hooks/useCanvasClock.ts`。本文件只剩挂载点。
import type { Stage } from '../../runtime/render.ts';
import { useCanvasArea } from './hooks/useCanvasArea.ts';

export function CanvasArea({ stage }: { readonly stage: Stage }) {
  const { hostRef } = useCanvasArea(stage);
  return (
    <div
      ref={hostRef}
      data-testid="canvas-area"
      style={{ flex: 1, minWidth: 0, overflow: 'hidden', background: 'var(--bg-app)', position: 'relative' }}
    >
      {/* 摄像头竖框 9:16 + 框外半透明蒙版：纯装饰层，pointer-events 全关，不挡画布命中 */}
      <div className="cam-frame" aria-hidden="true">
        <div className="cam-frame__box">
          <span className="cam-frame__tag">摄像头 1080×1920</span>
        </div>
      </div>
    </div>
  );
}
