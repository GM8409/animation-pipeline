// B8e · 绘画台的壳零件：竖条 / 工具条 / 骨坞
//
// 从 `PaintShell.tsx` 拆出来的理由与剪辑页一样（`check-size` 的函数 80 行硬线）：
// 取数留在壳里，落结果按块拆开。三段都只吃 props，不读 store。
//
// P2 再拆：入参类型 → `docks/paint-docks-model.ts`；对象态坞 → `docks/ObjectDocks`，
// 编辑态坞 → `docks/EditDocks`，骨架/结构坞 → `docks/SkeletonPanels`。
// 这个文件只剩"按态挑坞 + 摆公共块（参考图 / 日志 / 视图）"。
export type PaintView = 'assets' | 'layers';

export { PaintLayoutChrome, PaintPicker, PaintRail, PaintStatusBar, PaintToolbar } from './docks/PaintRailBar.tsx';

export { PaintStage } from './canvas/PaintStage.tsx';

import { ObjectDocks } from './docks/ObjectDocks.tsx';
import { EditDocks } from './docks/EditDocks.tsx';
import { SkeletonPanels } from './docks/SkeletonPanels.tsx';
import { ViewDock } from './docks/ViewDock.tsx';
import { EmptyState } from '../components/ui/EmptyState.tsx';
import type { PaintDocksProps } from './docks/paint-docks-model.ts';

export function PaintDocks(props: PaintDocksProps) {
  const { found, skeleton, edit = false } = props;
  if (found === null) {
    return (
      <aside className="docks" data-testid="paint-dock" data-mode="none">
        <EmptyState
          icon="image"
          title="先选一份素材"
          text="这个工程还没有素材：新建一份空白原型，再在对象态往里加部件。"
          action={
            <button type="button" className="btn btn--primary btn--sm" data-testid="paint-empty-new" onClick={props.onNewProto}>
              新建素材
            </button>
          }
        />
      </aside>
    );
  }
  const show =
    props.show ?? { grid: true, axes: true, others: true, solid: false, log: false };
  return (
    <aside className="docks" data-testid="paint-dock" data-mode={skeleton ? 'skeleton' : edit ? 'edit' : 'object'}>
      {edit ? <EditDocks {...props} /> : null}
      {props.selectionDock}
      {edit ? null : <ObjectDocks {...props} />}
      {skeleton || edit ? <SkeletonPanels {...props} /> : null}
      {props.refDock}
      {show.log ? props.logDock : null}
      <ViewDock show={show} onShow={props.onShow ?? (() => undefined)} edit={edit} />
    </aside>
  );
}
