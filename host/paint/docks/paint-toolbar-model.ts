// 工具条的入参类型与拼装（P2：类型从 `PaintRailBar.tsx` 搬出；2026-12-21 收工具切换与 props 拼装）。
import type { ReactNode } from 'react';
import type { PaintEditSub } from '../canvas/paint-points.ts';
import type { PaintCreateTool } from '../ops/paint-create.ts';
import type { PaintMode } from '../ops/paint-policy.ts';
import type { EraseMode } from '../ops/paint-brush-metrics.ts';
import { hasPartBrushEdit, hasPartGeometry } from '../canvas/paint-scene.ts';
import type { PaintState } from '../PaintShell.tsx';
import type { DockState } from './dock-availability.ts';
import type { PaintDockId } from './dock-layout.ts';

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

/** 工具条切换只碰这些会话态与动作；窄接口让互斥规则脱离整包 `PaintState` 也能单测。 */
export interface PaintToolSource {
  readonly brush: { readonly exit: () => void; readonly dock: { readonly toggle: () => void } };
  readonly createOpen: boolean;
  readonly createTool: PaintCreateTool | null;
  readonly toggleCreate: () => void;
  readonly exitCreate: () => void;
  readonly fieldOn: boolean;
  readonly setFieldOn: (on: boolean) => void;
  readonly edit: boolean;
  readonly editSub: PaintEditSub;
  readonly bindPick: boolean;
  readonly toggleBind: () => void;
  readonly setMode: (mode: PaintMode) => void;
}

export interface PaintToolCallbacks {
  readonly onCreate: () => void;
  readonly onSelect: () => void;
  readonly onField: () => void;
  readonly onBrush: () => void;
  readonly onSkeleton: (next: boolean) => void;
  readonly onEdit: (next: boolean) => void;
  readonly onBind: () => void;
}

/**
 * 工具条六个互斥入口集中在这里：除手绘开关自身外，每个动作都先退手绘（有笔迹会先落盘），
 * 再动自己的创建 / 引力场 / 绑定 / 模式开关。`onSelect` 顺手把对象态的三个工具一起收掉。
 */
export function paintToolCallbacksOf(src: PaintToolSource): PaintToolCallbacks {
  const leaveBrush = (): void => { src.brush.exit(); };
  return {
    onCreate: () => {
      leaveBrush();
      src.toggleCreate();
    },
    onSelect: () => {
      leaveBrush();
      if (src.createOpen || src.createTool !== null) src.exitCreate();
      if (src.fieldOn) src.setFieldOn(false);
      if (src.bindPick) src.toggleBind();
    },
    onField: () => {
      // 引力场只在编辑态的点 / 线 / 面可用；离开编辑或进骨架由迁移表统一收尾。
      if (src.edit && src.editSub !== 'bone') {
        leaveBrush();
        src.setFieldOn(!src.fieldOn);
      }
    },
    onBrush: () => src.brush.dock.toggle(),
    onSkeleton: (next) => {
      leaveBrush();
      src.setMode(next ? 'skeleton' : 'object');
    },
    onEdit: (next) => {
      leaveBrush();
      src.setMode(next ? 'edit' : 'object');
    },
    onBind: () => {
      leaveBrush();
      src.toggleBind();
    },
  };
}

/** 工具条的整包入参（`dockMenu` 仍由壳负责挂节点）：壳里只留一行展开。 */
export function toolbarPropsOf(paint: PaintState): Omit<PaintToolbarProps, 'dockMenu'> {
  return {
    skeleton: paint.skeleton,
    edit: paint.edit,
    createTool: paint.createTool,
    createOn: paint.createOpen,
    ...paintToolCallbacksOf(paint),
    fieldOn: paint.fieldOn,
    weight: paint.weight,
    brushOn: paint.brush.active || paint.brush.eraseActive,
    brushTarget: paint.brush.dock.target,
    skeletonTab: paint.skeletonTab,
    onSkeletonTab: paint.setSkeletonTab,
    current: paint.scene.current,
    part: paint.part,
    selected: paint.selParts.length + paint.selBones.length,
    editSub: paint.editSub,
    onSub: paint.setEditSub,
    editAction: paint.policy.actions.enterEdit,
    onFit: paint.fit,
    bindPick: paint.bindPick,
    bindAction: paint.policy.actions.bind,
    dirty: paint.draftDirty,
    onDone: paint.commitDraft,
    onCancel: paint.cancelDraft,
    onUndo: paint.undo,
    onRedo: paint.redo,
    canUndo: paint.canUndo,
    canRedo: paint.canRedo,
    undoBusy: paint.undoBusy,
    subLocked: paint.part !== null && !hasPartGeometry(paint.scene.found, paint.part),
  };
}

/** 「视图」菜单的可用性状态：从整包里挑出 `DockState` 口径。 */
export function dockMenuStateOf(paint: PaintState): DockState {
  const { scene, mode, editSub, skeletonTab, part, selParts, selBones, pending } = paint;
  return {
    mode,
    editSub,
    skeletonTab,
    part,
    partGeometry: hasPartGeometry(scene.found, part),
    partBrushEdit: hasPartBrushEdit(scene.found, part),
    selParts: selParts.length,
    selBones: selBones.length,
    hasPending: pending !== null,
  };
}

// 关坞 = 退对应工具。draw `closeDock`（dockRegistry.js:164）里的一串联动，
// 本页有对应工具的是这两条：引力场面板就是它的开关；创建坞关掉 = 退出创建（类型与待定件一起收，
// draw 那边是 `cancelPending()`）。
//
// 「视图」菜单把勾去掉、坞头 × 两处都走这一条，别让两边行为分叉。
export function offToolsOnClose(
  paint: {
    readonly setFieldOn: (on: boolean) => void;
    readonly exitCreate: () => void;
    readonly brush: {
      readonly dock: {
        readonly on: boolean;
        readonly eraser: EraseMode;
        readonly toggle: () => void;
        readonly setEraser: (next: EraseMode) => void;
      };
    };
    readonly weight: { readonly active: boolean; readonly toggle: () => void };
  },
  id: PaintDockId,
): void {
  if (id === 'field') paint.setFieldOn(false);
  if (id === 'create') paint.exitCreate();
  if (id === 'brush') {
    const { on, eraser, toggle, setEraser } = paint.brush.dock;
    if (eraser !== 'off') setEraser('off');
    else if (on) toggle();
  }
  if ((id === 'weight' || id === 'rig') && paint.weight.active) paint.weight.toggle();
}
