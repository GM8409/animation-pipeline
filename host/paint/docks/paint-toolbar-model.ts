// 工具条的入参类型（P2：从 `PaintRailBar.tsx` 的函数签名里搬出；顺手删掉那页搬走后留下的死 import）。
import type { PaintEditSub } from '../canvas/paint-points.ts';

export type PaintToolbarProps = {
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
};
