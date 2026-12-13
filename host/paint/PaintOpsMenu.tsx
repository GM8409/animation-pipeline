// 对象态右键菜单：draw 的 `#popOps` 里与 D 阶段有关的一组。
//
// 只负责摆按钮和把点击转给 `PaintStage`；可用性由调用方按选择集 / 图层锁判断。
// 坐标相对 stage，菜单本身不读选择集。
import { useEffect } from 'react';
import type { ReactElement } from 'react';

export function PaintOpsMenu({
  x,
  y,
  count,
  mirrorReason = '',
  onSuperPick,
  onTop,
  onBottom,
  onDuplicate,
  onMirror,
  onDelete,
  onClose,
}: {
  readonly x: number;
  readonly y: number;
  readonly count: number;
  /** 含骨选择时的镜像理由（"骨镜像暂不支持"）：非空即置灰。 */
  readonly mirrorReason?: string;
  readonly onSuperPick: () => void;
  readonly onTop: () => void;
  readonly onBottom: () => void;
  readonly onDuplicate: () => void;
  readonly onMirror: () => void;
  readonly onDelete: () => void;
  readonly onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const item = (label: string, run: () => void, disabled = false, reason = ''): ReactElement => (
    <button
      type="button"
      role="menuitem"
      className="paint-ops-item"
      disabled={disabled}
      title={disabled && reason !== '' ? reason : label}
      style={{ display: 'block', width: '100%', textAlign: 'left', margin: 0 }}
      onClick={() => {
        if (disabled) return;
        run();
      }}
    >
      {label}
    </button>
  );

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
        {item('超级选择', onSuperPick)}
        {item('置于顶层', onTop, count === 0)}
        {item('置于底层', onBottom, count === 0)}
        {item('复制实例', onDuplicate, count === 0)}
        {item('镜像复制', onMirror, count === 0 || mirrorReason !== '', mirrorReason || '复制一份并左右镜像')}
        {item('删除实例', onDelete, count === 0)}
      </div>
    </>
  );
}
