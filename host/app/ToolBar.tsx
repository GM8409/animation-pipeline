// F11-1 · 剪辑页顶部工具条
//
// 2026-12-13：三态开关（对象 / 编辑 / 骨架）从剪辑页移除。剪辑页没有“编辑素材”这一态；
// draw 的三态属于绘画台，不属于这里。
//
// 2026-12-16：观感照 draw 的 `.tgroup` + `.brush`（app.css 165–183）：按钮分组收进深色小圆角
// 组里，激活（播放中）用 `.brush.on` 的琥珀色；回执用 `.note` + 灰小字。
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { dispatchSession } from '@app/commands.ts';
import { onLiveT } from '@app/live-t.ts';
import { writeText } from '@components/dom-text.ts';
import { msOf } from '@components/ui/status-text.ts';

export function ToolBar({
  playing,
  t,
  total,
  onUndo,
  status,
  onOpenPlayback,
  camMask,
  onToggleCamMask,
  dockMenu,
}: {
  readonly playing: boolean;
  readonly t: number;
  readonly total: number;
  readonly onUndo: () => void;
  /** 撤销的结果（“已撤销 clips/pose.json（34 ms）”）：贴在撤销旁边。 */
  readonly status?: string;
  /** 就地放映：遮罩铺满主区、隐藏坞与侧栏，Esc / 点一下退出。不给就不显示按钮。 */
  readonly onOpenPlayback?: () => void;
  /** 摄像区蒙版开关（四周压暗、中间挖洞）。 */
  readonly camMask?: boolean;
  readonly onToggleCamMask?: () => void;
  /** 工具条最右「视图」按钮组（由壳里组装 ClipDockMenu 递进来）。 */
  readonly dockMenu?: ReactNode;
}) {
  // 播放中每帧只改这一个 span 的文字（不经过 store、不重渲染整棵树）；暂停后 store 回写同一帧，
// React 渲染出来的字与这里最后写的完全一致，不会跳一下。
  //
  // 2026-12-16：span 里**不再有 children**。曾经它既是 React 的子节点、又被 `textContent` 旁路改，
  // 而 `textContent` 会换掉 Text 节点——播放过一次之后 React 就开始往孤儿节点里写，
  // 时钟冻在暂停那一刻（症状：seek 之后画布动了、数字不动）。改走 `writeText` 的固定节点。
  const clockRef = useRef<HTMLSpanElement | null>(null);
  const clockNode = useRef<Text | null>(null);
  const writeClock = (text: string): void => writeText(clockRef.current, clockNode, text);
  // 每次渲染后校正一次（关掉播放、seek、换段都靠它），与旁路写的是同一个节点。
  useEffect(() => writeClock(`${t.toFixed(2)} / ${total.toFixed(2)} s`));
  useEffect(
    () => onLiveT((live) => writeClock(`${live.toFixed(2)} / ${total.toFixed(2)} s`)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- writeClock 每次渲染都是新函数，但它只碰 ref
    [total],
  );
  return (
    <div className="toolbar" data-testid="toolbar">
      <div className="tgroup">
        <button
          type="button"
          className={`brush${playing ? ' on' : ''}`}
          data-testid="play"
          onClick={() => dispatchSession({ k: playing ? 'pause' : 'play' })}
        >
          {playing ? '暂停' : '播放'}
        </button>
      </div>
      <span className="muted" data-testid="clock" ref={clockRef} />
      <span className="toolbar-gap" />
      {/* 放映：就地进放映态（遮罩铺满主区、隐藏坞与侧栏），不另开页。
          剪辑页的播放是"看着块走"，放映是"看成品"——同一份 render，入口抽在 host/play/playback.ts。 */}
      <div className="tgroup">
        <button
          type="button"
          className={`brush${camMask === true ? ' on' : ''}`}
          data-testid="cam-mask"
          data-on={camMask === true ? '1' : '0'}
          title="摄像区：四周压暗、中间挖出 9:16 画面取景框"
          onClick={() => onToggleCamMask?.()}
        >
          摄像区
        </button>
        <button type="button" className="brush" data-testid="play-open" title="就地放映成片（遮罩铺满主区，Esc / 点一下退出）" onClick={() => onOpenPlayback?.()}>
          放映
        </button>
        <button type="button" className="brush" data-testid="undo" title="撤销上一次写盘（文档层才有 .bak）" onClick={onUndo}>
          撤销
        </button>
      </div>
      {dockMenu === undefined ? null : (
        <div className="tgroup" data-testid="view-tgroup">
          {dockMenu}
        </div>
      )}
      {/* 竖条时代这句只显示“已撤销 ✓”（40px 塞不下）；挪到横条之后可以给全文。
          testid 用 `instance-status`：右栏那条同名回执在 2026-12-15 晚去重时删了（05 帧里同一句
          在工具条和右栏各报一遍），UI 上只剩这一条，但 `tools/probe-app.mjs`、`m5-flow.py`、
          `m9-carry.py` 都靠"全页恰好一个 `instance-status` 且非空"来确认回执在，所以 testid 落在这里。 */}
      <span
        className="note"
        data-testid="instance-status"
        title={status}
        style={{
          // 回执以“已”开头就是成功（已撤销 / 已平移 / 已写入 / 已删一块）。
          color: status === undefined ? '#8a8a96' : status.startsWith('已') ? '#7fb069' : '#d16a6a',
          flex: '0 1 auto',
          overflow: 'hidden',
          whiteSpace: 'nowrap',
          textOverflow: 'ellipsis',
        }}
      >
        {status ?? ''}
      </span>
      <span className="muted">{msOf(status)}</span>
    </div>
  );
}
