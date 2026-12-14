// F11-1 · 剪辑页顶部工具条
//
// 2026-12-13：三态开关（对象 / 编辑 / 骨架）从剪辑页移除。剪辑页没有“编辑素材”这一态；
// draw 的三态属于绘画台，不属于这里。
import { useEffect, useRef } from 'react';
import { dispatchSession } from './commands.ts';
import { onLiveT } from './live-t.ts';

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
  // 播放中每帧只改这一个 span 的文字（不经过 store、不重渲染整棵树）；暂停后 store 回写同一帧，
  // React 渲染出来的字与这里最后写的完全一致，不会跳一下。
  const clockRef = useRef<HTMLSpanElement | null>(null);
  useEffect(
    () =>
      onLiveT((live) => {
        const el = clockRef.current;
        if (el !== null) el.textContent = `${live.toFixed(2)} / ${total.toFixed(2)} s`;
      }),
    [total],
  );
  return (
    <div className="toolbar" data-testid="toolbar">
      <button type="button" data-testid="play" onClick={() => dispatchSession({ k: playing ? 'pause' : 'play' })}>
        {playing ? '暂停' : '播放'}
      </button>
      <span className="muted" data-testid="clock" ref={clockRef}>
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
          // 只按“成功 / 失败”分色：回执以“已”开头就是成功（已撤销 / 已平移 / 已写入 / 已删一块）。
          color: status === undefined ? '#8a8a96' : status.startsWith('已') ? '#7fb069' : '#d16a6a',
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
