// 剪辑页工具条的「视图」按钮 + 下拉：手动开合属性 / 姿态通道 / 时间轴三块坞。
//
// 照绘画台 `DockMenu`（draw `#viewBtn` + `#viewMenu`）：按钮显示已开数量，
// 下拉用 draw 的 `.panelmenu .viewmenu` 样式，portal 挂 body 防止被坞压住。
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CLIP_DOCK_MENU } from '@app/docks/clip-dock-layout.ts';
import type { ClipDockId, ClipDockLayout } from '@app/docks/clip-dock-layout.ts';

export function ClipDockMenu({ layout }: { readonly layout: ClipDockLayout }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const btn = useRef<HTMLButtonElement | null>(null);
  const box = useRef<HTMLDivElement | null>(null);

  const place = (): void => {
    const rect = btn.current?.getBoundingClientRect();
    if (rect === undefined) return;
    setAt({ top: rect.bottom + 6, left: Math.max(8, rect.right - 194) });
  };

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (event: PointerEvent): void => {
      const target = event.target as Node;
      if (box.current?.contains(target) === true || btn.current?.contains(target) === true) return;
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false);
    };
    const onMove = (): void => place();
    addEventListener('pointerdown', onDown);
    addEventListener('keydown', onKey);
    addEventListener('resize', onMove);
    addEventListener('scroll', onMove, true);
    return () => {
      removeEventListener('pointerdown', onDown);
      removeEventListener('keydown', onKey);
      removeEventListener('resize', onMove);
      removeEventListener('scroll', onMove, true);
    };
  }, [open]);

  return (
    <>
      <button
        ref={btn}
        type="button"
        className="brush"
        data-testid="clip-dock-menu"
        title="视图：开合属性 / 姿态通道 / 时间轴"
        aria-expanded={open}
        onClick={() => {
          place();
          setOpen((prev) => !prev);
        }}
      >
        视图
        {layout.openIds.length === 0 ? '' : ` ${layout.openIds.length}`}
      </button>
      {open
        ? createPortal(
            <div
              ref={box}
              className="panelmenu viewmenu"
              data-testid="clip-dock-menu-list"
              role="menu"
              style={{ position: 'fixed', top: at.top, left: at.left, zIndex: 9999, maxHeight: '70vh' }}
            >
              <div className="viewmenu-t">属性面板</div>
              <div className="pm-sep" />
              <div className="viewmenu-list" data-testid="clip-dock-menu-items">
                {CLIP_DOCK_MENU.map((item) => (
                  <label key={item.id}>
                    <input
                      type="checkbox"
                      data-testid={`dock-menu-${item.id}`}
                      checked={layout.isOpen(item.id)}
                      onChange={() => layout.toggle(item.id as ClipDockId)}
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </div>
              <div className="pm-sep" />
              <div className="viewmenu-foot">
                <button
                  type="button"
                  className="pm-item"
                  data-testid="dock-menu-close-all"
                  onClick={() => {
                    layout.closeAll();
                    setOpen(false);
                  }}
                >
                  全部收起
                </button>
                <button type="button" className="pm-item" data-testid="dock-menu-dismiss" onClick={() => setOpen(false)}>
                  关闭
                </button>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}