// F11-1 · "落结果"那一半：就绪后的整棵树（左侧双栏 / 全幅画布 + 悬浮工具条 + 悬浮坞 + 时间轴）
//
// `AppShell` 只做四态分派与键盘；取数在 `hooks/useShell.ts`，组合在这里。
//
// 2026-12-17 晚：剪辑区照绘画台改成"整块画布 + 悬浮件"：
//   - 右侧整栏关掉，`ClipStage` 的画布铺满左侧双栏以外的全部区域（绘画台同款网格底色）；
//   - 工具条浮在画布左上；属性 / 姿态通道两个 dock 浮在画布右侧；时间轴浮在底边；
//   - 顶部按钮组加「摄像区」开关，点了才出现四周压暗、中间挖洞的取景蒙版。
import { useState } from 'react';
import type { CSSProperties } from 'react';
import type { Clip } from '@contract/schema/clip.ts';
import { clipAt } from '@runtime/render.ts';
import { textBlocksOf } from '@runtime/channels.ts';
import { PageOverlays } from '@components/ui/PageOverlays.tsx';
import { dispatchSession } from '@app/commands.ts';
import type { useStage } from '@app/hooks/useStage.ts';
import type { Shell } from '@app/hooks/useShell.ts';
import { ClipLeft } from '@app/ClipLeft.tsx';
import { ClipStage } from '@app/ClipStage.tsx';
import { ClipDocks } from '@app/side/ClipDocks.tsx';
import { TimelineRow } from '@app/side/TimelineRow.tsx';
import { ToolBar } from '@app/ToolBar.tsx';
import { gotoPaint } from '@host/nav.ts';
import { protoOfSelection } from '@host/lookup.ts';
import { useSubEdit } from '@app/hooks/useSubEdit.ts';
import { subCallbacks } from '@app/docks/sub-callbacks.ts';
import { spansOf } from '@app/spans.ts';
import { useStatus } from '@app/status.ts';
import { PlaybackOverlay } from '@app/playback/PlaybackOverlay.tsx';
import { DockGateContext } from '@paint/docks/dock-gate.ts';
import type { DockGate } from '@paint/docks/dock-gate.ts';
import { useClipDockLayout } from '@app/docks/clip-dock-layout.ts';
import type { ClipDockId } from '@app/docks/clip-dock-layout.ts';
import { ClipDockMenu } from '@app/docks/ClipDockMenu.tsx';

export function Editor({ shell }: { readonly shell: Shell }) {
  const { state, t, playing, selectedId, selection, bid, stage, edits, undo, view, setView, sideOpen, setSideOpen, total } = shell;
  const status = useStatus();
  const cut = cutOf(stage, t);
  // 时间轴的字幕加 / 改（属性面板那份在 ClipDocks 里另算）。
  const subEdit = useSubEdit(cut.clipStart);
  const subs = subCallbacks(cut.clip, subEdit);
  const [timelineH, setTimelineH] = useState(200);
  const [playback, setPlayback] = useState(false);
  const [camMask, setCamMask] = useState(false);
  // 右坞 / 时间轴开合（默认全开；坞头 ×、视图菜单、全部收起都走同一份 layout）。
  const docks = useClipDockLayout();
  const gate: DockGate = {
    isOpen: (id) => docks.isOpen(id as ClipDockId),
    toggle: (id) => docks.toggle(id as ClipDockId),
    close: (id) => docks.close(id as ClipDockId),
  };
  const beats = stage?.project.beats?.beats ?? [];
  const spans = spansOf(state.scene?.clips ?? []);
  const onSelectBid = (next: string | null) => dispatchSession({ k: 'select.bid', bid: next });
  return (
    <DockGateContext.Provider value={gate}>
    <div
      className="shell clip-shell"
      data-testid="shell"
      data-state="ready"
      data-clips={state.scene?.clips.length ?? 0}
      data-playing={playing ? '1' : '0'}
      data-selected={selectedId ?? ''}
      data-sel-shapes={selection.shapes.length}
      data-side={sideOpen ? view : 'closed'}
      data-cam-mask={camMask ? '1' : '0'}
      style={{
        // 左侧双栏（宽度由内容撑）| 右侧整块画布。工具条 / 坞 / 时间轴全部浮在画布上。
        gridTemplateColumns: 'auto minmax(0, 1fr)',
        gridTemplateRows: 'minmax(0, 1fr)',
        '--clip-timeline-h': docks.isOpen('timeline') ? `${timelineH}px` : '0px',
      } as CSSProperties}
    >
      <ClipLeft shell={shell} />
      <ClipStage
        stage={stage}
        blank={isBlankCut(cut.clip)}
        camMask={camMask}
        onPick={() => {
          setView('projects');
          setSideOpen(true);
        }}
        onPaint={() => gotoPaint(t, selectedId, protoOfSelection(stage, t, selectedId))}
      />
      <ToolBar
        playing={playing}
        t={t}
        total={total}
        onUndo={() => void undo.undo()}
        status={status}
        onOpenPlayback={() => setPlayback(true)}
        camMask={camMask}
        onToggleCamMask={() => setCamMask((prev) => !prev)}
        dockMenu={<ClipDockMenu layout={docks} />}
      />
      <ClipDocks shell={shell} onSelectBid={onSelectBid} />
      {docks.isOpen('timeline') ? (
        <TimelineRow
          clip={cut.clip}
          instanceId={selectedId}
          at={cut.at}
          clipStart={cut.clipStart}
          beats={beats}
          spans={spans}
          bid={bid}
          onSelectBid={onSelectBid}
          onEdit={edits.edit}
          onSubAdd={subs.onSubAdd}
          onSubPatch={subs.onSubPatch}
          timelineH={timelineH}
          onTimelineResize={setTimelineH}
        />
      ) : null}
      {playback ? <PlaybackOverlay onExit={() => setPlayback(false)} /> : null}
      <PageOverlays />
    </div>
    </DockGateContext.Provider>
  );
}

/**
 * 空段的判据：这一段一条行为块、一句字幕都没有。
 *
 * 不能用"这一帧没东西"——那在 appear 之前、vanish 之后也成立，播放时会一闪一闪。
 * 加完段播放头落在新段起点、画布全黑，手测第一反应是"坏了"，所以要有这句话。
 */
function isBlankCut(clip: Clip | null): boolean {
  return clip !== null && clip.behaviors.length === 0 && textBlocksOf(clip).length === 0;
}

/**
 * 取这一段的相关量：段内时刻 `at`、段本身 `clip`、这一段在全片里的起点 `clipStart`。
 * 三处（播放头 / 段条 / 姿态坞）都要用，分开各算一次就会各差一个累加误差。
 */
function cutOf(stage: ReturnType<typeof useStage>, t: number) {
  const at = stage === null ? 0 : clipAt(stage, t).local;
  const clip = stage === null ? null : clipAt(stage, t).clip;
  return { clip, at, clipStart: t - at };
}