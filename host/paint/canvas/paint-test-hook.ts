// 只给实测脚本用的只读钩子：把当前适配（`fitOf` 的结果）挂到 `window.__paintFit`。
//
// 为什么需要：`docs/shots/**/*.py` 里的画布点击全是 `canvas 盒 + 猜的像素`，
// 而 `paint-geom.ts:21` 的 `fitOf` 是"内容居中 + 22% 边"——画布尺寸一变、夹具内容一变，
// 同一个像素就落到别处（2026-12-15 实测：竖条 120→48 后 `m2-brush` 落笔直接换部件）。
// 有了这个钩子，脚本可以按**素材局部坐标**（`part.box` 里那些数）点，布局改动就不用再调一遍。
//
// 只在"有人问"的时候才挂（dev 下 vite 会注入 `import.meta.env`；`tsconfig.host` 没装 vite 类型，
// 所以这里读的是最小形状，而不是 `import.meta.env` 的完整类型）。生产构建里 `DEV` 是 false，什么也不做。
import type { Fit } from './paint-geom.ts';

const env = (import.meta as unknown as { env?: { DEV?: boolean } }).env;

export function exposeFit(fit: Fit): void {
  if (env === undefined || env.DEV !== true) return;
  (window as unknown as { __paintFit?: Fit }).__paintFit = fit;
}
