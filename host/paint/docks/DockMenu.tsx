// 工具条最右那颗「面板」：draw `#viewBtn` + `#viewMenu` 的迁移。
//
// 为什么要它：坞改成"事件唤出"之后，就必然要有一个人能手动把某张卡叫出来（或者全收掉），
// 否则用户点了叉关掉「参考图」就再也找不到入口。draw 的做法就是这个下拉里的十几个 checkbox。
// 样式直接用 draw 的 `.panelmenu` / `.viewmenu` / `.pm-item`。
//
// 用 portal 挂在 body 上：工具条在画布左上、坞在右侧浮层（z-index 7），
// 下拉若留在工具条里就会被坞压住点不到（手测时 Playwright 报的是 "subtree intercepts pointer events"）。
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { DOCK_MENU } from './dock-layout.ts';
import { dockAvailable } from './dock-availability.ts';
import type { DockState } from './dock-availability.ts';
import type { PaintDockId, PaintDockLayout } from './dock-layout.ts';

export function DockMenu({ layout, state, onClosed, items = DOCK_MENU }: {
  readonly layout: PaintDockLayout;
  readonly state: DockState;
  readonly onClosed?: (id: PaintDockId) => void;
  /** 当前工作区实际挂出来的坞（默认素材台面全部 15 张；剪辑区给「显示 / 视图」+「日志」）。 */
  readonly items?: readonly { readonly id: PaintDockId; readonly label: string }[];
}) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const btn = useRef<HTMLButtonElement | null>(null);
  const box = useRef<HTMLDivElement | null>(null);

  /** 关面板 = 退对应工具（draw `closeDock` 里那几条联动）：交给壳去收工具，这里只管开合。 */
  const flip = (id: PaintDockId): void => {
    const wasOpen = layout.isOpen(id);
    layout.toggle(id);
    if (wasOpen) onClosed?.(id);
  };

  const place = (): void => {
    const rect = btn.current?.getBoundingClientRect();
    if (rect === undefined) return;
    // 右对齐到按钮右缘：这一列本来就在画布最右，左对齐会跑出窗口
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
        data-testid="paint-dock-menu"
        title="视图：手动叫出 / 收起某一张（坞平时跟着选中项自己跳）"
        aria-expanded={open}
        onClick={() => { place(); setOpen((prev) => !prev); }}
      >
        视图
        {layout.openIds.length === 0 ? '' : ` ${layout.openIds.length}`}
      </button>
      {open
        ? createPortal(
            <div
              ref={box}
              className="panelmenu viewmenu"
              data-testid="paint-dock-menu-list"
              role="menu"
              style={{ position: 'fixed', top: at.top, left: at.left, zIndex: 9999, maxHeight: '70vh' }}
            >
              {/* 三段：标题钉顶 / 中段列表可滚 / 底栏「全部收起 · 关闭」钉底。
                  「全部收起」原来跟 checkbox 一起排在滚动区里，列表一长就跟着滚没了（2026-12-17 截图）。 */}
              <div className="viewmenu-t">属性面板</div>
              <div className="pm-sep" />
              <div className="viewmenu-list" data-testid="paint-dock-menu-items">
                {items.map((item) => {
                  const ok = dockAvailable(item.id, state);
                  return (
                    <label key={item.id} className={ok ? undefined : 'off'} title={ok ? undefined : `当前状态打不开「${item.label}」`}>
                      <input
                        type="checkbox"
                        data-testid={`dock-menu-${item.id}`}
                        disabled={!ok}
                        checked={ok && layout.isOpen(item.id)}
                        onChange={() => flip(item.id)}
                      />
                      <span>{item.label}</span>
                    </label>
                  );
                })}
              </div>
              <div className="pm-sep" />
              <div className="viewmenu-foot">
                <button type="button" className="pm-item" data-testid="dock-menu-close-all" onClick={() => { for (const id of layout.openIds) onClosed?.(id); layout.closeAll(); setOpen(false); }}>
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