// 坞列的 top 跟工具条的真实下沿走，不按视口宽度猜。
//
// 起因（2026-12-17）：draw 的 `.docks{top:86px}` 是按它工具条底 39px 留的 47px 缝，本页收到 47px。
// 当时用 `@media (max-width:1200px)` 回退 86px，想着"窄到工具条折行才退回"——结果用户窗口
// 1391 物理 / 125% 缩放 ≈ 1113 CSS 宽、侧边浏览器 981 宽都还在**单行**就落进媒体查询，
// 坞顶又变回 86px（截图里凭空多出一节）。
// 折行与否只有量工具条自己才知道：这里测 `[data-testid="paint-toolbar"]` 的下沿，
// 把 `下沿 + 8px` 写进 `.wrap.studio` 的 `--paint-docks-top`，
// CSS 里 `.docks { top: var(--paint-docks-top, 47px) }`。
//
// 重量的时机（2026-12-17 二修）：只挂 ResizeObserver 不够——侧边浏览器里切到编辑态
// 工具条从 1 行折成 2 行（高 29 → 66），RO 回调没来（页面没出帧时浏览器不派发），
// 坞顶还停在 48px，压在「完成 / 取消」上。折行是 React 内容变了才发生的，
// 所以每次渲染后用 useLayoutEffect 直接量一遍（deps 省了 = 每次渲染都跑），
// RO 与 resize 监听留作文字加载 / 窗口缩放的兜底。
import { useLayoutEffect, type RefObject } from 'react';

export function useDocksTop(wrapRef: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    if (wrap === null) return undefined;
    const bar = wrap.querySelector<HTMLElement>('[data-testid="paint-toolbar"], [data-testid="clip-toolbar"]');
    if (bar === null) return undefined;
    const apply = (): void => {
      const bottom = bar.getBoundingClientRect().bottom - wrap.getBoundingClientRect().top;
      wrap.style.setProperty('--paint-docks-top', `${Math.round(bottom) + 8}px`);
    };
    apply();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(apply);
    ro?.observe(bar);
    window.addEventListener('resize', apply);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', apply);
    };
  });
}