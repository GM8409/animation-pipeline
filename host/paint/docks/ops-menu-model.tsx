// 右键菜单的类型与两个小件（P2：从 `PaintOpsMenu.tsx` 搬出）。
//
// `useEscClose` 的注释是这个仓库里最贵的一条经验，搬动时原样带过来，别删：
// Esc 监听必须只挂一次（回调走 ref），否则真键盘按 Esc 关不掉。
import { useEffect, useRef } from 'react';
import type { ReactElement } from 'react';

export type PaintOpsMenuProps = {
  readonly x: number;
  readonly y: number;
  /** 选中实例数（部件）。 */
  readonly partCount: number;
  /** 选中骨数；`partCount + boneCount` 才是 draw `sel` 的 count。 */
  readonly boneCount: number;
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
};

/** 菜单项：`disabled` 时 `title` 说原因，点击空转（菜单自己不管关，调用方关）。
 *  样式走 draw 的 `.pop-btn`（part-lab.css），`testId` 给行为测试一把稳定钥匙。 */
export function menuItem(label: string, run: () => void, disabled = false, reason = '', testId?: string): ReactElement {
  return (
    <button
      type="button"
      role="menuitem"
      className="pop-btn"
      data-testid={testId}
      disabled={disabled}
      title={disabled && reason !== '' ? reason : label}
      onClick={() => {
        if (disabled) return;
        run();
      }}
    >
      {label}
    </button>
  );
}

/** Esc 关菜单：**监听只挂一次**，回调走 ref。
 *
 * 为什么不用 `[onClose]` 依赖：`onClose` 每次渲染都是新函数，effect 就每次卸载重挂；
 * 而 Esc 同时会触发上层（`paint-keys`）转对象态 → 一次状态更新 → 重渲染。
 * 浏览器派发时会快照监听器列表，**派发中被摘掉的监听器不会再被调用**，
 * 于是"Esc 关菜单"在真键盘下永远命中不了（合成事件能过，实测踩过这个坑）。
 */
export function useEscClose(onClose: () => void): void {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') closeRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
