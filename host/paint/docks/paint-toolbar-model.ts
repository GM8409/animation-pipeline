// 工具条的入参类型（P2：从 `PaintRailBar.tsx` 的函数签名里搬出；顺手删掉那页搬走后留下的死 import）。
import type { ReactNode } from 'react';
import type { PaintEditSub } from '../canvas/paint-points.ts';
import type { PaintCreateTool } from '../ops/paint-create.ts';

export type PaintToolbarProps = {
  /** 工具条最右的「面板」下拉（draw 的 `#viewBtn`）：由壳里组装成节点递进来。 */
  readonly dockMenu?: ReactNode;
  readonly skeleton: boolean;
  readonly edit: boolean;
  readonly current: string | null;
  /** 选中的部件（绘画态的实例）：顶栏面包屑 `素材 · 部件`，照 draw 的「图层名 · 实例名」。 */
  readonly part: string | null;
  readonly selected: number;
  readonly editSub: PaintEditSub;
  readonly onSub: (next: PaintEditSub) => void;
  readonly onSkeleton: (next: boolean) => void;
  readonly onEdit: (next: boolean) => void;
  /** 进编辑的门槛（`paintPolicy.actions.enterEdit`）：没选实例 / 骨时按钮点不动，title 说原因。 */
  readonly editAction?: { readonly enabled: boolean; readonly reason: string };
  readonly onFit: () => void;
  /** 对象态绑定拾取：点「绑定」再点骨。 */
  readonly bindPick?: boolean;
  readonly bindAction?: { readonly enabled: boolean; readonly reason: string };
  readonly onBind?: () => void;
  /** 编辑草稿有没有改过：没改过时「完成 / 取消」置灰，同 draw。 */
  readonly dirty: boolean;
  readonly onDone: () => void;
  readonly onCancel: () => void;
  /** 撤销上一次写盘（文档层 `.bak`，一级；多级留给 git，architecture arch-1.7 D9）。 */
  readonly onUndo: () => void;
  readonly onRedo?: () => void;
  /** 当前平面有没有可退的（编辑会话 / 姿态栈 / 对象态 .bak）。 */
  readonly canUndo?: boolean;
  readonly canRedo?: boolean;
  readonly undoBusy: boolean;
  /** 手绘实例：点 / 线 / 面没有拓扑可编辑，按钮禁用（只留画笔）。 */
  readonly subLocked?: boolean;
  /** 对象态「创建」：按钮点亮 = 创建开着（还没挑类型时 createTool 为 null）。 */
  readonly createOn?: boolean;
  /** 选中的创建类别（null = 还没挑，坞里只摆「可创建类别」）。 */
  readonly createTool?: PaintCreateTool | null;
  readonly onCreate?: () => void;
  /** 对象态「选择」：退回选择，收起创建 / 绑定 / 引力场。 */
  readonly onSelect?: () => void;
  /** 编辑态「引力场」：与面板同一条开关。 */
  readonly fieldOn?: boolean;
  readonly onField?: () => void;
  /** 编辑态「归点笔刷」：draw 的 `#weightBtn`。 */
  readonly weight?: { readonly active: boolean; readonly canActivate: boolean; readonly reason: string; readonly toggle: () => void };
  /** 恒显示组里的「手绘」：draw 的 `#toolBrush`。 */
  readonly brushOn?: boolean;
  readonly brushTarget?: string | null;
  readonly onBrush?: () => void;
  /** 骨架态的两个页签（draw 的 `#skeletonTools`）。 */
  readonly skeletonTab?: 'tree' | 'pose';
  readonly onSkeletonTab?: (next: 'tree' | 'pose') => void;
};
