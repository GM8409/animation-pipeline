// 对象态右键菜单：draw 的 `#popOps` 里与 D 阶段有关的一组。
//
// 只负责摆按钮和把点击转给 `PaintStage`；可用性由调用方按选择集 / 图层锁判断。
// 坐标相对 stage，菜单本身不读选择集。
import { useEffect, useRef } from 'react';
import type { ReactElement } from 'react';

export function PaintOpsMenu({
  x,
  y,
  count,
  step,
  targetName = '',
  mirrorReason = '',
  onSuperPick,
  onTop,
  onBottom,
  onDuplicate,
  onMirror,
  onDelete,
  onStep,
  onClose,
}: {
  readonly x: number;
  readonly y: number;
  readonly count: number;
  /** 方向键步长（屏幕像素，draw `#stepPx` 0.1–40）。 */
  readonly step: number;
  /** 方向键挪谁（draw `popTargetName`）；空 = 没选实例，步长那行整块收起。 */
  readonly targetName?: string;
  /** 含骨选择时的镜像理由（"骨镜像暂不支持"）：非空即置灰。 */
  readonly mirrorReason?: string;
  readonly onSuperPick: () => void;
  readonly onTop: () => void;
  readonly onBottom: () => void;
  readonly onDuplicate: () => void;
  readonly onMirror: () => void;
  readonly onDelete: () => void;
  readonly onStep: (next: number) => void;
  readonly onClose: () => void;
}) {
  // Esc 关菜单：**监听只挂一次**，回调走 ref。
  //
  // 为什么不用 `[onClose]` 依赖：`onClose` 每次渲染都是新函数，effect 就每次卸载重挂；
  // 而 Esc 同时会触发上层（`paint-keys`）转对象态 → 一次状态更新 → 重渲染。
  // 浏览器派发时会快照监听器列表，**派发中被摘掉的监听器不会再被调用**，
  // 于是"Esc 关菜单"在真键盘下永远命中不了（合成事件能过，实测踩过这个坑）。
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') closeRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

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
        {count === 0 ? null : (
          // draw `#popStep`：只在选了实例时露出；骨没有键盘微调。
          <div
            className="paint-ops-step"
            data-testid="paint-ops-step"
            style={{ borderTop: '1px solid #343442', marginTop: 3, padding: '5px 6px 0' }}
          >
            <label className="muted" style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12 }}>
              步长
              <input
                type="number"
                data-testid="paint-step-px"
                aria-label="方向键步长"
                min={0.1}
                max={40}
                step={0.5}
                value={step}
                title="方向键每次移动多少屏幕像素"
                onChange={(event) => onStep(Number(event.target.value))}
                style={{ width: 62 }}
              />
              px
            </label>
            <p className="muted" data-testid="paint-ops-step-hint" style={{ margin: '3px 0 0', fontSize: 11 }}>
              {`方向键移动 ${targetName === '' ? '选中内容' : targetName}`}
            </p>
          </div>
        )}
      </div>
    </>
  );
}
