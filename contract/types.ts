// B0a · 契约里的"每帧算的"那一半（arch-1.7 D2：data 进文件，view 不进文件）
//
// 文档类型（Project / Clip / Behavior / Prototype / Baseline）一律由 schema 推断，
// 这里只放不能从 JSON 推断的东西：brand 坐标、每帧中间产物、调试快照。

import type { ZodType } from 'zod';
import type { InspectorGroup } from './inspector.ts';

/** 世界坐标（像素无关）。与 Screen 不同型：anim 里 camRect 手算、屏幕与实例盒子混用，是同一类 bug 的温床。 */
export type World = Readonly<{ x: number; y: number }> & { readonly __world: unique symbol };

/** 世界坐标只有一个造法，省得每处 `as World`（B4 的换算会用别的入口）。 */
export const world = (x: number, y: number): World => ({ x, y }) as World;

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
export const ATTR_GROUPS = [
  'position',
  'shape',
  'opacity',
  'content',
  'attention',
  'structure',
  'relation',
] as const;

export type AttrGroup = (typeof ATTR_GROUPS)[number];

/**
 * 通用动词表（arch-1.7 D7 的表）。素材的能力表里**不许**出现这些名字：
 * 它们由账本分派，素材再声明一次就变成"两条路写同一个属性组"。
 *
 * 计数留了个口径问题：D7 的行是 8 条，正文写"A12 的七个动词"。
 * 这里按表来（8 条），不改文档——等 B2 求值器真要用计数时再定。
 */
export const GENERAL_VERBS = [
  'appear',
  'vanish',
  'move',
  'morph',
  'type',
  'emphasize',
  'derive',
  'point',
] as const;

/**
 * D7 的表：动词 → 它写哪几个属性组。冲突检测（同轨同刻，交集非空即冲突）照这张表判。
 *
 * 与 `GENERAL_VERBS` 是两个问题：那张管"这些名字不许出现在素材的能力表里"，
 * 这张管"这条行为动了什么"。已实现的动词必须在两张表里都有——由测试守，不靠人记。
 */
export const VERB_WRITES: Readonly<Record<string, readonly AttrGroup[]>> = {
  appear: ['position', 'opacity'],
  vanish: ['position', 'opacity'],
  move: ['position'],
  morph: ['shape'],
  type: ['content'],
  emphasize: ['attention'],
  derive: ['structure'],
  point: ['relation'],
};

/**
 * 素材（原型）拿到的快照：只读，改它不生效——想改就发动作（arch-1.7 D6）。
 *
 * 四个量各自只有一条来源，不许互相推：
 *   `at`        位置（position 组）。`appear` 的初值；`move` 改的是它。
 *   `structure` 结构量（structure 组）：现在只有"这根骨转多少度"。`pose:<骨>` 改的是它。
 *   `content`   内容量（content 组）：现在只有文字。`type` 改的是它——**不进 `spec`**，
 *               因为 `spec` 是"它是什么"（换它等于换实例），而逐字揭示是同一实例的时间过程。
 *   `spec`      构造参数（"它是什么"）。换它就是换一个实例。
 * `box` 是**派生快照**（`at` + 本地 measure 的偏移），只给命中与选中框用；
 * 它不是位置的真源——拿它反推位置会让"转一下骨"把实例挪走。
 */
export interface InstanceView {
  readonly id: InstanceId;
  /** 由 `appear.params.proto` 给：这一帧该用哪份素材。数据里没有实例表（B8 推论 1）。 */
  readonly proto: string;
  readonly at: World;
  readonly structure: Readonly<Record<string, number>>;
  /** 内容：空对象 = 用原型自己的文案。`{ text: '' }` = 明确画空（`type` 的第 0 帧）。 */
  readonly content: Readonly<{ readonly text?: string }>;
  readonly box: Box;
  /** 实例整体缩放（出生时 appear.params.scale，缺省 1）；围绕实例原点缩放。 */
  readonly scale?: number;
  /** 实例整体旋转（度，appear.params.rot，缺省 0）；围绕实例原点顺时针为正。 */
  readonly rot?: number;
  /** 未旋转的局部盒（已含 scale，相对实例原点）；只在 rot ≠ 0 时给出，给编辑器的 OBB / 拖拽使用。 */
  readonly localBox?: Box;
  readonly alpha: number;
  /** 注意力强度（attention 组）。`emphasize` 改的是它；视觉表现归 B6，B2 只保证数值进账本与 hash。 */
  readonly focus: number;
  /** 视差层（R5）：0 = 不跟镜头动，1 = 完全跟随。**不进 box、不进 z**，只在 world→screen 用。 */
  readonly depth: number;
  readonly z: number;
  readonly spec: Readonly<Record<string, unknown>>;
  /**
   * 指向（relation 组）。`point` 写它。**B5 没有任何渲染面读它**（arch-1.6：relation 归 B8），
   * 它只进账本与 `callHash`——加这个字段是为了"写进去的东西看得见"，不是为了画面。
   * 可选：没有 `point` 的实例不带这个键，`callHash` 里也不会多一个 `null`。
   */
  readonly relation?: Relation;
}

/** `point` 的目标：一个实例 / 落点名，或一个世界点。 */
export interface Relation {
  readonly target: string | { readonly x: number; readonly y: number };
}

/** 一次绘制调用："调了哪个原型的哪个入口 + 入参的规范化快照"，不记函数引用（arch-1.7 D10）。 */
export interface DrawCall {
  readonly proto: string;
  readonly entry: 'draw' | 'measure';
  readonly id: InstanceId;
  readonly args: readonly unknown[];
}

/**
 * 画布的最小能力面（arch-1.7 D3 的 `draw(ctx, view)`）。
 *
 * 不直接写 `CanvasRenderingContext2D`：contract / runtime 的 tsconfig 是 `lib: ES2022`，
 * 没有 DOM。好处有两个：runtime 碰不到 `document`（环境纯度靠类型就挡住一半）；
 * 测试可以喂一个记录器，断言"画到哪、画多大"，不需要 happy-dom 的 canvas。
 */
export interface Raster {
  save(): void;
  restore(): void;
  translate(dx: number, dy: number): void;
  /** 弧度（画布坐标系，顺时针为正）。 */
  rotate(radians: number): void;
  scale(factor: number): void;
  /** 整层不透明度（0..1）。入场淡入靠它，不靠改每个 paint 的颜色。 */
  alpha(value: number): void;
  /** 填充矩形（当前坐标系），`radius` > 0 时四角圆角；只给程序化/文本/媒体用，几何实例走 `mesh`。 */
  rect(x: number, y: number, w: number, h: number, color: string, radius?: number): void;
  /** 填充/描一条 SVG path（当前坐标系）。 */
  path(d: string, paint: { fill?: string; stroke?: string; lineWidth?: number }): void;
  /**
   * 几何实例的 mesh：点集 + 面（可带洞）+ 不闭合线。
   * 面按 `evenodd` 填充；`stroke` 有值才描边，线宽是当前坐标系的单位。
   */
  mesh(
    points: readonly (readonly [number, number])[],
    faces: readonly { readonly loop: readonly number[]; readonly holes?: readonly (readonly number[])[] }[],
    wires: readonly (readonly [number, number])[],
    paint: { readonly fill?: string; readonly stroke?: string; readonly lineWidth?: number },
  ): void;
  /** 文本，垂直基线为字母中线；`x` 是锚点，按 `align` 对齐。 */
  text(text: string, x: number, y: number, opts: { align: TextAlign; font: string; color: string }): void;
  /**
   * 把 `draw` 画进一张隔离的临时层，再按当前变换 / 透明度合回主画布。
   * 给带橡皮挖洞（erase 笔）的手绘用：临时层里可以 `cutPath` 只擦自己这件的像素，
   * 不会把背景或后面的部件一起擦掉。渲染擦除掩码时必须同时实现 `isolate` 与 `cutPath`；
   * 没实现时运行时直接报错，不会静默丢掉挖洞。
   */
  isolate?(draw: (raster: Raster) => void): void;
  /** 在 `isolate` 的临时层里用 destination-out 擦掉一条圆头描边路径。 */
  cutPath?(d: string, lineWidth: number): void;
  /**
   * 量一段文字在给定字体下的宽度（当前坐标系单位）。
   *
   * 可选：浏览器适配器用 `ctx.measureText`；测试的记录器可以不给，调用方退回
   * “宽字符 1em / 窄字符 0.5em”的估算。文字排版必须走这一条，不能按字符数硬断。
   */
  measureText?(text: string, font: string): number;
}

export type TextAlign = 'left' | 'center' | 'right';

/** 能力声明：素材说"我能被怎么动"，不实现就进不了片子（arch-1.7 D1/D4）。 */
export interface ActionSpec<P = unknown> {
  readonly name: string;
  readonly writes: readonly AttrGroup[];
  readonly params: ZodType<P>;
}

/**
 * 素材（原型）的运行时形态：只交四件（arch-1.7 D3）。
 * 文档层叫 `Prototype`（proto.json），运行时叫 `Material`——两个名字分开，
 * 免得"文档里的字段"和"运行时的方法"在一个类型里搅在一起。
 */
export interface Material {
  readonly kind: string;
  readonly spec: ZodType<Record<string, unknown>>;
  readonly actions: readonly ActionSpec[];
  draw(raster: Raster, view: InstanceView): void;
  measure?(view: InstanceView): Box;
  /**
   * 检查器自述：素材只交“我额外有哪些字段”，不返回 React/DOM，也不声明 channel。
   * channel 的公共模板由宿主按实例落在哪条轨给；没有实现时只显示公共模板。
   */
  inspect?(view: InstanceView): readonly InspectorGroup[];
}

/** `frameAt(t)` 的返回：基线网只存 callHash，失败时靠 calls 与 instances 能 diff 出"哪一条多了"。 */
export interface FrameInfo {
  readonly t: Secs;
  readonly callHash: string;
  readonly calls: readonly DrawCall[];
  readonly instances: readonly InstanceView[];
}
