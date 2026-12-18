// 剪辑区顶栏「添加」按钮 + 浮动添加面板（portal 到 body，和「视图」下拉同一套 .panelmenu 外观）。
//
// 面板只列当前片段已导入过的素材原型（clip.behaviors 里的 appear proto，去重）。
// 普通模式：点一项 → 回调按当前画幅中心+fit 添加。
// 「框选」模式：点亮后点一项 → 回调让画布进入框选摆放（十字光标，左键拖虚线框）。
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface ClipAddMenuProps {
  readonly assets: readonly string[];
  readonly busy?: boolean;
  /** 正处在框选摆放态（等待画布拖框）：按钮保持点亮。 */
  readonly armed?: boolean;
  readonly onAddCenter: (kind: string) => void;
  readonly onArmBBox: (kind: string) => void;
}

export function ClipAddMenu({ assets, busy = false, armed = false, onAddCenter, onArmBBox }: ClipAddMenuProps) {
  const [open, setOpen] = useState(false);
  const [bbox, setBBox] = useState(false);
  const [at, setAt] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const btn = useRef<HTMLButtonElement | null>(null);
  const box = useRef<HTMLDivElement | null>(null);

  const place = (): void => {
    const rect = btn.current?.getBoundingClientRect();
    if (rect === undefined) return;
    const width = 236;
    setAt({ top: rect.bottom + 6, left: Math.min(Math.max(8, window.innerWidth - width - 8), Math.max(8, rect.left)) });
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

  useEffect(() => {
    if (!open) setBBox(false);
  }, [open]);

  return (
    <>
      <button
        ref={btn}
        type="button"
        className={`brush${open || armed ? ' on' : ''}`}
        data-testid="clip-add"
        data-on={open || armed ? '1' : '0'}
        aria-expanded={open}
        title={armed ? '框选添加中：在画布左键拖出虚线框，Esc 取消' : '添加：从片段已导入素材里加一份到画布'}
        onClick={() => {
          place();
          setOpen((prev) => !prev);
        }}
      >
        添加
      </button>
      {open
        ? createPortal(
            <div
              ref={box}
              className="panelmenu clip-add-menu"
              data-testid="clip-add-panel"
              role="menu"
              style={{ position: 'fixed', top: at.top, left: at.left, zIndex: 9999, width: 236, maxHeight: '62vh' }}
            >
              <div className="clip-add-head">
                <span className="clip-add-title">添加素材</span>
                <button
                  type="button"
                  className={`clip-add-mode${bbox ? ' on' : ''}`}
                  data-testid="clip-add-bbox"
                  data-on={bbox ? '1' : '0'}
                  aria-pressed={bbox}
                  title={bbox ? '退出框选模式' : '框选添加：点素材后在画布左键拖出虚线框'}
                  onClick={() => setBBox((value) => !value)}
                >
                  框选
                </button>
              </div>
              <p className="note clip-add-note" data-testid="clip-add-note">
                {bbox ? '点一份素材，然后在画布左键拖出虚线框，素材 bbox 会按比例贴合框内。' : '点素材：放到当前画幅中心并等比适配；也可切到「框选」按拖出的框摆放。'}
              </p>
              <div className="pm-sep" />
              <div className="clip-add-list" data-testid="clip-add-list" data-count={assets.length}>
                {assets.length === 0 ? (
                  <p className="note clip-add-empty">当前片段还没有导入素材，先在左侧「导入」。</p>
                ) : (
                  assets.map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      className="pm-item clip-add-item"
                      data-testid={`clip-add-item-${kind}`}
                      disabled={busy}
                      title={bbox ? `框选添加 ${kind}` : `居中适配添加 ${kind}`}
                      onClick={() => {
                        setOpen(false);
                        if (bbox) {
                          setBBox(false);
                          onArmBBox(kind);
                        } else {
                          onAddCenter(kind);
                        }
                      }}
                    >
                      <span className="dot" style={{ background: '#5b7fae' }} />
                      <span className="nm">{kind}</span>
                      <span className="tag">{bbox ? '框选' : '＋'}</span>
                    </button>
                  ))
                )}
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}