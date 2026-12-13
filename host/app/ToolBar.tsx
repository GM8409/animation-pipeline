// F11-1 · 剪辑页顶部工具条
//
// 2026-12-13：三态开关（对象 / 编辑 / 骨架）从剪辑页移除。剪辑页没有“编辑素材”这一态；
// draw 的三态属于绘画台，不属于这里。
import { dispatchSession } from './commands.ts';

export function ToolBar({
  playing,
  t,
  total,
  onUndo,
  status,
}: {
  readonly playing: boolean;
  readonly t: number;
  readonly total: number;
  readonly onUndo: () => void;
  /** 撤销的结果（“已撤销 clips/pose.json（34 ms）”）：贴在撤销旁边。 */
  readonly status?: string;
}) {
  return (
    <div className="toolbar" data-testid="toolbar">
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
      {/* 竖条时代这句只显示“已撤销 ✓”（40px 塞不下）；挪到横条之后可以给全文。 */}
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
