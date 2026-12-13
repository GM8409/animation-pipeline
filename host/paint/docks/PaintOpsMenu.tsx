// 对象态右键菜单：draw 的 `#popOps` 里与 D 阶段有关的一组。
//
// 只负责摆按钮和把点击转给 `PaintStage`；可用性由调用方按选择集 / 图层锁判断。
// 坐标相对 stage，菜单本身不读选择集。
//
// P2：入参类型 + `menuItem` + `useEscClose` → `ops-menu-model.ts`；步长行 → `OpsMenuStep.tsx`。
import { OpsMenuStep } from './OpsMenuStep.tsx';
import { menuItem, useEscClose } from './ops-menu-model.tsx';
import type { PaintOpsMenuProps } from './ops-menu-model.tsx';

export function PaintOpsMenu(props: PaintOpsMenuProps) {
  const { x, y, count, step, targetName = '', mirrorReason = '', onClose } = props;
  useEscClose(onClose);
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
        className="paint-ops"
        style={{
          position: 'absolute',
          left: x,
          top: y,
          zIndex: 41,
          minWidth: 168,
          padding: 4,
          display: 'flex',
          flexDirection: 'column',
          gap: 3,
          background: '#1b1b24',
          border: '1px solid #343442',
          borderRadius: 6,
          boxShadow: '0 10px 28px rgba(0,0,0,.45)',
        }}
      >
        <p className="muted" style={{ margin: '2px 6px 4px' }}>
          {count > 0 ? `已选 ${count} 项` : '未选中'}
        </p>
        {menuItem('超级选择', props.onSuperPick)}
        {menuItem('置于顶层', props.onTop, count === 0)}
        {menuItem('置于底层', props.onBottom, count === 0)}
        {menuItem('复制实例', props.onDuplicate, count === 0)}
        {menuItem('镜像复制', props.onMirror, count === 0 || mirrorReason !== '', mirrorReason || '复制一份并左右镜像')}
        {menuItem('删除实例', props.onDelete, count === 0)}
        {count === 0 ? null : <OpsMenuStep step={step} targetName={targetName} onStep={props.onStep} />}
      </div>
    </>
  );
}
