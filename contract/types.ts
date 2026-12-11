// B0a · 契约里的"每帧算的"那一半（arch-1.7 D2：data 进文件，view 不进文件）
//
// 文档类型（Project / Clip / Behavior / Prototype / Baseline）一律由 schema 推断，
// 这里只放不能从 JSON 推断的东西：brand 坐标、每帧中间产物、调试快照。

/** 世界坐标（像素无关）。与 Screen 不同型：anim 里 camRect 手算、屏幕与实例盒子混用，是同一类 bug 的温床。 */
export type World = Readonly<{ x: number; y: number }> & { readonly __world: unique symbol };

/** 屏幕坐标（画布像素）。 */
export type Screen = Readonly<{ x: number; y: number }> & { readonly __screen: unique symbol };

/** 世界坐标矩形。存盘时由 schema 的 BoxSchema 校验，这里是它的只读视图。 */
export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export type Secs = number;
/** 层级 id：'A' | 'A:cell:2' | 'A:head'（arch-1.7 D3）。 */
export type InstanceId = string;
export type ClipId = string;

/** 属性组：同轨同刻两条行为 writes 交集非空即冲突（arch-1.7 D7）。 */
export type AttrGroup =
  | 'position'
  | 'shape'
  | 'opacity'
  | 'content'
  | 'attention'
  | 'structure'
  | 'relation';

/** 素材（原型）拿到的快照：只读，改它不生效——想改就发动作（arch-1.7 D6）。 */
export interface InstanceView {
  readonly id: InstanceId;
  readonly box: Box;
  readonly alpha: number;
  readonly focus: number;
  readonly z: number;
  readonly spec: Readonly<Record<string, unknown>>;
}

/** 一次绘制调用："调了哪个原型的哪个入口 + 入参的规范化快照"，不记函数引用（arch-1.7 D10）。 */
export interface DrawCall {
  readonly proto: string;
  readonly entry: 'draw' | 'measure';
  readonly id: InstanceId;
  readonly args: readonly unknown[];
}

/** `frameAt(t)` 的返回：基线网只存 callHash，失败时靠 calls 与 instances 能 diff 出"哪一条多了"。 */
export interface FrameInfo {
  readonly t: Secs;
  readonly callHash: string;
  readonly calls: readonly DrawCall[];
  readonly instances: readonly InstanceView[];
}
