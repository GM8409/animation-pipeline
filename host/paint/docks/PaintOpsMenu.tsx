// 对象态右键菜单：draw 的 `#popOps` 里与 D 阶段有关的一组。
//
// 只负责摆按钮和把点击转给 `PaintStage`；可用性由调用方按选择集 / 图层锁判断。
// 坐标相对 stage，菜单本身不读选择集。
//
// P2：入参类型 + `menuItem` + `useEscClose` → `ops-menu-model.ts`；步长行 → `OpsMenuStep.tsx`。
// 外壳与按钮全走 draw 的 `.pop` / `.pop-sec` / `.pop-actions` / `.pop-btn`（part-lab.css 已随
// host/ui/draw/part-lab.css 加载），这里只留定位用的内联 left/top。
import { OpsMenuStep } from './OpsMenuStep.tsx';
import { menuItem, useEscClose } from './ops-menu-model.tsx';
import type { PaintOpsMenuProps } from './ops-menu-model.tsx';

/** draw `popActionLabels`：>1 复制/删除选中对象；纯骨 复制骨/删除骨；单选实例 复制实例/删除实例。 */
function actionLabels(partCount: number, boneCount: number): { readonly dup: string; readonly del: string } {
  const total = partCount + boneCount;
  if (total > 1) return { dup: '复制选中对象', del: '删除选中对象' };
  if (partCount === 0) return { dup: '复制骨', del: '删除骨' };
  return { dup: '复制实例', del: '删除实例' };
}

export function PaintOpsMenu(props: PaintOpsMenuProps) {
  const { x, y, partCount, boneCount, step, targetName = '', mirrorReason = '', onClose } = props;
  useEscClose(onClose);
  const total = partCount + boneCount;
  const labels = actionLabels(partCount, boneCount);
  return (
    <>
      <div
        aria-hidden
        style={{ position: 'fixed', inset: 0, zIndex: 40 }}
        onPointerDown={onClose}
        onContextMenu={(event) => {
          event.preventDefault();
          onClose();
        }}
      />
      <div
        role="menu"
        data-testid="paint-ops-menu"
        className="pop"
        style={{ position: 'absolute', left: x, top: y, zIndex: 41 }}
      >
        <section className="pop-sec">
          <div className="pop-title">操作</div>
          <div className="pop-actions">
            {menuItem('超级选择', props.onSuperPick, false, '', 'paint-ops-superpick')}
            {partCount > 0 ? menuItem('置于顶层', props.onTop, false, '', 'paint-ops-top') : null}
            {partCount > 0 ? menuItem('置于底层', props.onBottom, false, '', 'paint-ops-bottom') : null}
            {total > 0 ? menuItem(labels.dup, props.onDuplicate, false, '', 'paint-ops-dup') : null}
            {partCount > 0
              ? menuItem('镜像复制', props.onMirror, mirrorReason !== '', mirrorReason || '复制所选实例并就地水平镜像', 'paint-ops-mirror')
              : null}
            {total > 0 ? menuItem(labels.del, props.onDelete, false, '', 'paint-ops-delete') : null}
          </div>
        </section>
        {partCount > 0 ? <OpsMenuStep step={step} targetName={targetName} onStep={props.onStep} /> : null}
      </div>
    </>
  );
}
