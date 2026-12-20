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
import type { PaintEditView, PaintFieldView } from './paint-test-edit.ts';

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
  /** 创建待定件这一帧真画出去的顶点（世界坐标）；没画 = null。 */
  __paintCreatePoints?: readonly { readonly x: number; readonly y: number }[] | null;
  /** 当前这一帧的骨段（世界 = 素材局部坐标；`boneSticksOf` 的结果）：骨探测辅助工具按它映射到画布像素。 */
  __paintBones?: readonly { readonly id: string; readonly x1: number; readonly y1: number; readonly x2: number; readonly y2: number }[];
  /** 单根骨段；没这根骨 = null。 */
  __paintBone?: (boneId: string) => { readonly id: string; readonly x1: number; readonly y1: number; readonly x2: number; readonly y2: number } | null;
  /** 编辑态这一帧的点 / 边 / 面快照（最新一帧）；非编辑态 / 没画出点 = null 或空快照。 */
  __paintEditSnapshot?: PaintEditView | null;
  /** 取当前帧编辑快照的函数入口（`__paintEdit()`）。 */
  __paintEdit?: () => PaintEditView | null;
  /** 这一帧实际画出的引力场半径圈（画布 CSS px）；没显示 = null。 */
  __paintFieldSnapshot?: PaintFieldView | null;
  /** 取当前帧引力场范围圈的函数入口（`__paintField()`）。 */
  __paintField?: () => PaintFieldView | null;
  /** 别名组：`fit` 就是 `{scale, ox, oy}`，给新脚本一把统一钥匙；旧钩子保留不删。 */
  __paint?: {
    readonly fit: Fit;
    readonly view: Fit;
    readonly part: ((partId: string) => { x: number; y: number } | null) | null;
    readonly points: ((partId: string) => readonly (readonly [number, number])[] | null) | null;
    readonly createPoints: readonly { readonly x: number; readonly y: number }[] | null;
    readonly edit: PaintEditView | null;
    readonly field: PaintFieldView | null;
  };
}

/** 每次暴露后把别名组刷新一遍：四个钩子各自到齐的时机不一样，别假设顺序。 */
function publish(target: Hooks): void {
  target.__paint = {
    fit: target.__paintFit ?? { scale: 1, ox: 0, oy: 0 },
    view: target.__paintView ?? { scale: 1, ox: 0, oy: 0 },
    part: target.__paintPart ?? null,
    points: target.__paintPoints ?? null,
    createPoints: target.__paintCreatePoints ?? null,
    edit: target.__paintEditSnapshot ?? null,
    field: target.__paintFieldSnapshot ?? null,
  };
}

function hooks(): Hooks | null {
  if (env === undefined || env.DEV !== true) return null;
  return window as unknown as Hooks;
}

function exposeFit(fit: Fit): void {
  const target = hooks();
  if (target === null) return;
  target.__paintFit = fit;
  publish(target);
}

function exposePartFinder(find: (partId: string) => { x: number; y: number } | null): void {
  const target = hooks();
  if (target === null) return;
  target.__paintPart = find;
  publish(target);
}

function exposeView(view: Fit): void {
  const target = hooks();
  if (target === null) return;
  target.__paintView = view;
  publish(target);
}

function exposePointsReader(
  find: (partId: string) => readonly (readonly [number, number])[] | null,
): void {
  const target = hooks();
  if (target === null) return;
  target.__paintPoints = find;
  publish(target);
}

/** 创建待定件本帧画出的真实顶点（世界坐标）；渲染分支被摘掉时这里就是 null，测试能抓到。 */
/** 这一帧实际画出的骨段（世界坐标）。骨探测辅助工具拿它按 fit 映射到画布像素确认"canvas 上真的有骨"。 */
function exposeBones(
  sticks: readonly { readonly id: string; readonly x1: number; readonly y1: number; readonly x2: number; readonly y2: number }[],
): void {
  const target = hooks();
  if (target === null) return;
  const list = sticks.map((item) => ({ id: item.id, x1: item.x1, y1: item.y1, x2: item.x2, y2: item.y2 }));
  target.__paintBones = list;
  target.__paintBone = (boneId) => list.find((item) => item.id === boneId) ?? null;
}

function exposeCreatePoints(
  points: readonly { readonly x: number; readonly y: number }[] | null,
): void {
  const target = hooks();
  if (target === null) return;
  target.__paintCreatePoints = points;
  publish(target);
}

/**
 * 编辑态这一帧的点 / 边 / 面快照（`drawEditOverlay` 每帧回调）；非编辑态给 null，
 * 没画出点给空快照。每帧都刷新，别留上一帧旧值。
 */
function exposeEditView(view: PaintEditView | null): void {
  const target = hooks();
  if (target === null) return;
  target.__paintEditSnapshot = view;
  target.__paintEdit = () => target.__paintEditSnapshot ?? null;
  publish(target);
}

/** 这一帧实际画出的引力场半径圈；每帧刷新，关掉 / 没光标给 null，别留上一帧旧值。 */
function exposeFieldView(view: PaintFieldView | null): void {
  const target = hooks();
  if (target === null) return;
  target.__paintFieldSnapshot = view;
  target.__paintField = () => target.__paintFieldSnapshot ?? null;
  publish(target);
}

/** 读当前帧编辑快照（`PAINTLAB.editView()` 与 `__paintEdit()` 同一份）；非编辑态 = null。 */
function readEditView(): PaintEditView | null {
  const target = hooks();
  if (target === null) return null;
  return target.__paintEditSnapshot ?? null;
}

/** 测试钩子统一命名空间：调用方只从这里取，不逐函数导出。 */
export const paintTestHooks = {
  exposeFit,
  exposePartFinder,
  exposeView,
  exposePointsReader,
  exposeBones,
  exposeCreatePoints,
  exposeEditView,
  exposeFieldView,
  readEditView,
};
