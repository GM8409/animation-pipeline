// B3b / B6a / B6b · 剪辑页画布：挂一次孤岛，之后播放/命中都不经过 React 的渲染
//
// 三条纪律破了任何一条，`__perf.renders === 0` 就再也测不出来：
//   1. 播放时**不写 store**（`t` 写进去 = 每个订阅者都重渲染）；
//   2. 命中用 `island.t()` 而不是 store 里的 `t`（播放中两者不同）；
//   3. 画布内部分辨率 = 宿主 CSS 尺寸 × dpr（2026-12-17 起铺满右侧，不再是输出尺寸小框）。
//
// 2026-12-17：视口底色 / 网格沿用绘画台 `drawBackdrop`；
// 摄像区蒙版从"常驻"改成按顶部「摄像区」按钮开关（`camMask`），作为独立兄弟层盖在画布上。
import type { Stage } from '@runtime/render.ts';
import { useCanvasArea } from '@app/hooks/useCanvasArea.ts';

export function CanvasArea({ stage, camMask }: { readonly stage: Stage; readonly camMask: boolean }) {
  const { hostRef } = useCanvasArea(stage);
  return (
    <div className="clip-canvas-root" data-testid="canvas-area" data-cam-mask={camMask ? '1' : '0'}>
      <div ref={hostRef} className="clip-canvas-host" />
      {camMask ? (
        /* 摄像区：四周半透明黑、中间 9:16 挖洞；纯装饰层，pointer-events 全关，不挡画布命中 */
        <div className="cam-frame" aria-hidden="true">
          <div className="cam-frame__box">
            <span className="cam-frame__tag">摄像头 1080×1920</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}