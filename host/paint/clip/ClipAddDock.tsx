// 剪辑区「添加」坞：照「创建几何」坞的形态（DockFrame 壳 + 「类型」分段 + 说明 note）。
//
// 类型：素材 | 文字。
//   素材 → 当前片段已导入的素材原型列表（居中适配 / 「框选」后到画布拖框摆放）；
//   文字 → 在当前播放头加一句字幕块（加完自动选中，在「实例属性」里改写内容 / 样式）。
// 行为同「创建几何」：默认不预选类型，先给一句「选一个类型」；再点一次当前类型 = 取消选中。
import { useState } from 'react';
import { DockFrame } from '../../components/dock/DockFrame.tsx';

export interface ClipAddDockProps {
  readonly assets: readonly string[];
  readonly busy?: boolean;
  /** 正处在框选摆放态（等待画布拖框）：提示与工具条按钮保持点亮。 */
  readonly armed?: boolean;
  readonly onAddCenter: (kind: string) => void;
  readonly onArmBBox: (kind: string) => void;
  readonly onAddText: () => void;
}

type AddType = 'asset' | 'text' | null;

export function ClipAddDock({ assets, busy = false, armed = false, onAddCenter, onArmBBox, onAddText }: ClipAddDockProps) {
  const [type, setType] = useState<AddType>(null);
  const [bbox, setBBox] = useState(false);
  return (
    <DockFrame id="add" title="添加" page="clip">
      <div data-testid="clip-add-panel" className="clip-add-dock">
        <div className="row">
          <span>类型</span>
          <div className="seg">
            <button
              type="button"
              className={type === 'asset' ? 'on' : undefined}
              data-testid="clip-add-type-asset"
              data-on={type === 'asset' ? '1' : undefined}
              aria-label="添加素材"
              title="素材：把片段已导入的原型加到画布"
              onClick={() => setType((prev) => (prev === 'asset' ? null : 'asset'))}
            >
              素材
            </button>
            <button
              type="button"
              className={type === 'text' ? 'on' : undefined}
              data-testid="clip-add-type-text"
              data-on={type === 'text' ? '1' : undefined}
              aria-label="添加文字"
              title="文字：在播放头加一句字幕"
              onClick={() => setType((prev) => (prev === 'text' ? null : 'text'))}
            >
              文字
            </button>
          </div>
        </div>
        {type === null ? (
          <p className="note">选一个类型：素材 加到画布，文字 在播放头加一句字幕。</p>
        ) : null}
        {type === 'asset' ? (
          <>
            <div className="clip-add-head">
              <span className="clip-add-title">素材</span>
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
              {armed
                ? '框选添加中：在画布左键拖出虚线框（Esc 取消）；也可再点一份素材切换。'
                : bbox
                  ? '点一份素材，然后在画布左键拖出虚线框，素材 bbox 会按比例贴合框内。'
                  : '点素材：放到当前画幅中心并等比适配；也可切到「框选」按拖出的框摆放。'}
            </p>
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
                      if (bbox) onArmBBox(kind);
                      else onAddCenter(kind);
                    }}
                  >
                    <span className="dot" style={{ background: '#5b7fae' }} />
                    <span className="nm">{kind}</span>
                    <span className="tag">{bbox ? '框选' : '＋'}</span>
                  </button>
                ))
              )}
            </div>
          </>
        ) : null}
        {type === 'text' ? (
          <>
            <div className="btns">
              <button type="button" data-testid="clip-add-text" disabled={busy} onClick={onAddText}>
                添加文字
              </button>
            </div>
            <p className="note" data-testid="clip-add-text-note">
              在当前播放头加一句 1.5s 字幕（段尾挤不下会夹住）；加完自动选中，在「实例属性」里改写内容与样式。
            </p>
          </>
        ) : null}
      </div>
    </DockFrame>
  );
}