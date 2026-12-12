// F11-1 · 顶部工具条（从 `ModeRail` 拆出来的那一半）
//
// draw 的页面上，"模式 + 当前工具组 + 撤销/重做 + 适配视图"是**画布顶上的一条**（`web/index.html`
// 的 #cvBox 上方），左侧竖条只管"打开哪个面板"。这里先搬"模式 + 播放 + 撤销"，工具组留给 B6d。
import type { Mode } from './session.ts';
import { dispatchSession } from './commands.ts';

/** 三态开关（draw 的 对象 / 编辑 / 骨架；子工具属 B6d）。 */
const MODES = [
  { id: 'object', label: '对象' },
  { id: 'edit', label: '编辑' },
  { id: 'skeleton', label: '骨架' },
] as const satisfies readonly { readonly id: Mode; readonly label: string }[];

export function ToolBar({
  mode,
  playing,
  t,
  total,
  onUndo,
  status,
}: {
  readonly mode: Mode;
  readonly playing: boolean;
  readonly t: number;
  readonly total: number;
  readonly onUndo: () => void;
  /** 撤销的结果（"已撤销 clips/pose.json（34 ms）"）：贴在撤销旁边。 */
  readonly status?: string;
}) {
  return (
    <div className="toolbar" data-testid="toolbar">
      {MODES.map((entry) => (
        <button
          key={entry.id}
          type="button"
          data-testid={`mode-${entry.id}`}
          data-on={mode === entry.id ? '1' : '0'}
          onClick={() => dispatchSession({ k: 'mode', mode: entry.id })}
        >
          {entry.label}
        </button>
      ))}
      <span className="toolbar-gap" />
      <button type="button" data-testid="play" onClick={() => dispatchSession({ k: playing ? 'pause' : 'play' })}>
        {playing ? '暂停' : '播放'}
      </button>
      <span className="muted" data-testid="clock">
        {t.toFixed(2)} / {total.toFixed(2)} s
      </span>
      <span className="toolbar-gap" />
      <button type="button" data-testid="undo" title="撤销上一次写盘（文档层才有 .bak）" onClick={onUndo}>
        撤销
      </button>
      {/* 竖条时代这句只显示"已撤销 ✓"（40px 塞不下）；挪到横条之后可以给全文。 */}
      <span
        data-testid="undo-status"
        title={status}
        style={{
          color: status === undefined ? '#8a8a96' : status.startsWith('已撤销') ? '#7fb069' : '#d16a6a',
          fontSize: 11,
          overflow: 'hidden',
          whiteSpace: 'nowrap',
          textOverflow: 'ellipsis',
        }}
      >
        {status ?? ''}
      </span>
    </div>
  );
}
