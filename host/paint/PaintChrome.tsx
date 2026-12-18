// B8e · 绘画台的壳零件：竖条 / 工具条 / 骨坞
//
// 从 `PaintShell.tsx` 拆出来的理由与剪辑页一样（`check-size` 的函数 80 行硬线）：
// 取数留在壳里，落结果按块拆开。三段都只吃 props，不读 store。
//
// P2 再拆：入参类型 → `docks/paint-docks-model.ts`；对象态坞 → `docks/ObjectDocks`，
// 编辑态坞 → `docks/EditDocks`，骨架/结构坞 → `docks/SkeletonPanels`。
// 这个文件只剩"按态挑坞 + 摆公共块（参考图 / 日志 / 视图）"。
export type PaintView = 'assets' | 'layers' | 'clips';

export { PaintLayoutChrome, PaintPicker, PaintRail, PaintStatusBar, PaintToolbar } from './docks/PaintRailBar.tsx';

export { PaintStage } from './canvas/PaintStage.tsx';

import { ObjectDocks } from './docks/ObjectDocks.tsx';
import { EditDocks } from './docks/EditDocks.tsx';
import { SkeletonPanels } from './docks/SkeletonPanels.tsx';
import { FieldDock } from './docks/FieldDock.tsx';
import { ViewDock } from './docks/ViewDock.tsx';
import { EmptyState } from '../components/ui/EmptyState.tsx';
import { DockGateContext } from './docks/dock-gate.ts';
import type { DockGate } from './docks/dock-gate.ts';
import type { PaintDocksProps } from './docks/paint-docks-model.ts';

export function PaintDocks(props: PaintDocksProps) {
  const { found, skeleton, edit = false, layout } = props;
  if (found === null) {
    return (
      <aside className="docks" data-testid="paint-dock" data-mode="none">
        <EmptyState
          icon="image"
          title="先选一份素材"
          text="这个工程还没有素材：新建一份空白原型，再在对象态往里加部件。"
          action={
            <div className="btns">
              <button type="button" data-testid="paint-empty-new" onClick={props.onNewProto}>
                新建素材
              </button>
            </div>
          }
        />
      </aside>
    );
  }
  const show =
    props.show ?? { grid: true, axes: true, others: true, solid: false, cameraMask: true };
  // 闸门 = 显隐注册表 + 关坞联动：坞头 × 关掉后，「视图」菜单的勾自然会跟上（同一份 layout）。
  const gate: DockGate | null =
    layout === undefined
      ? null
      : {
          isOpen: layout.isOpen,
          toggle: layout.toggle,
          close: (id) => { layout.close(id); props.onCloseDock?.(id); },
        };
  // 显隐交给注册表（draw 的 `hidden`）：卡片照旧全挂，能不能看见由 `dock-layout` 说了算。
  // 全关时 `.docks` 里一张卡都不占位，坞就等于关掉了（draw 里也是这个效果）。
  return (
    <DockGateContext.Provider value={gate}>
      <aside className="docks" data-testid="paint-dock" data-mode={skeleton ? 'skeleton' : edit ? 'edit' : 'object'} data-open-count={layout?.openIds.length ?? 0}>
        {/* draw 的坞列是浮在画布右侧的卡片堆，没有"检查器"这一条总标题：
            每块卡片自己的 dock-head 就是标题，再加一层总标题会在画布上飘一行无主文字。 */}
        {edit ? <EditDocks {...props} /> : null}
        {props.selectionDock}
        {edit ? null : <ObjectDocks {...props} />}
        {skeleton || edit ? <SkeletonPanels {...props} /> : null}
        {props.field == null ? null : <FieldDock field={props.field} />}
        {props.layerDock}
        {props.refDock}
        {/* 日志坞常挂：显隐归注册表（「显示 / 视图」里那个勾现在也走注册表，两边不会打架） */}
        {props.logDock}
        <ViewDock show={show} onShow={props.onShow ?? (() => undefined)} edit={edit} />
      </aside>
    </DockGateContext.Provider>
  );
}
