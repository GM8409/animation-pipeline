// 只给实测脚本用的只读钩子：把"这一帧画在哪儿"和"某个部件在世界坐标的哪儿"挂到 window。
//
// 为什么需要：`docs/shots/**/*.py` 里的画布点击全是 `canvas 盒 + 猜的像素`，
// 而 `paint-geom.ts:21` 的 `fitOf` 是"内容居中 + 22% 边"——画布尺寸一变、夹具内容一变，
// 同一个像素就落到别处（2026-12-15 实测：竖条 120→48 后 `m2-brush` 落笔直接换部件）。
// 有了这两个钩子，脚本可以按**素材局部坐标**点，布局改动就不用再调一遍。
//
// 为什么部件中心在 TS 侧算、不在 Python 侧复算：`part.box` 是**骨局部**坐标，
// 到世界坐标要过骨端点 + 骨角 + `unit` + `rot`（`partHandlesOf`）。Python 再算一遍就是第二份契约，
// 迟早和渲染不一致——所以只留 `__paintPart(id)`，答案由渲染这套代码自己给。
//
// 只在 dev 里挂（vite 注入 `import.meta.env`；`tsconfig.host` 没装 vite 类型，所以读最小形状）。
// 生产构建里 `DEV` 为 false，整段不生效；不读不写任何页面状态。
import type { Fit } from './paint-geom.ts';

const env = (import.meta as unknown as { env?: { DEV?: boolean } }).env;

interface Hooks {
  /** 这一帧的适配（`fitOf` 的结果）。 */
  __paintFit?: Fit;
  /** 当前实际视图（缩放/平移后 = viewRef，否则 = fit）；⑨ 切换 fit 实测用。 */
  __paintView?: Fit;
  /** 部件盒中心（世界 = 素材局部坐标）；没有这件、或算不出来时返回 null。 */
  __paintPart?: (partId: string) => { x: number; y: number } | null;
  /** 部件显式点集（骨局部，⑪/⑤ 实测读点位移用）；没有点集 = null。 */
  __paintPoints?: (partId: string) => readonly (readonly [number, number])[] | null;
}

function hooks(): Hooks | null {
  if (env === undefined || env.DEV !== true) return null;
  return window as unknown as Hooks;
}

export function exposeFit(fit: Fit): void {
  const target = hooks();
  if (target !== null) target.__paintFit = fit;
}

export function exposePartFinder(find: (partId: string) => { x: number; y: number } | null): void {
  const target = hooks();
  if (target !== null) target.__paintPart = find;
}

export function exposeView(view: Fit): void {
  const target = hooks();
  if (target !== null) target.__paintView = view;
}

export function exposePointsReader(
  find: (partId: string) => readonly (readonly [number, number])[] | null,
): void {
  const target = hooks();
  if (target !== null) target.__paintPoints = find;
}
