// B2c · 命令（arch-4 G6 的最小成员）：组件只派发，谁落盘由 app 层决定
//
// 为什么组件不许自己写数据：行为轨在测试里单独渲染（没有 app 外壳、没有 writer），
// 一旦它自己 fetch，测试要么起一个假服务器，要么就只能断言"发出了请求"——
// 两种都在验实现，不是验行为。派发一条描述清楚的动作，落盘归 B3 的 op。
export interface DragEdgeCommand {
  readonly type: 'drag.edge';
  /** 拖的是哪一块：报错与撤销都要指到块，不是"某一刻"。 */
  readonly bid: string;
  /** 新时长（秒）。`at` 不变：拖右端改的是时长，不是起点。 */
  readonly dur: number;
}

/** 拖整块：改起点，时长不变（`at + dur` 一起走，块不会缩）。 */
export interface DragMoveCommand {
  readonly type: 'drag.move';
  readonly bid: string;
  /** 新起点（秒），不会小于 0。 */
  readonly at: number;
}

export type DragCommand = DragEdgeCommand | DragMoveCommand;

export type Command = DragCommand;
