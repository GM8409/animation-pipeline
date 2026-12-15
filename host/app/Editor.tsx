// F11-1 · "落结果"那一半：就绪后的整棵树（竖条 / 工具条 / 画布 / 右栏 / 时间轴）
//
// `AppShell` 只做四态分派与键盘；取数在 `hooks/useShell.ts`，组合在这里。
//
// 2026-12-15 布局：底部只留时间轴（可拖高）；属性 / 姿态通道常驻右栏下半（见 `side/SideColumn.tsx`）。
// 2026-12-13：剪辑页去掉三态与骨架结构编辑。素材内部（三态、骨树、绑定、权重）回绘画台；
// 这里只剩“一个素材 = 一个实例”的摆位、时间轴、行为、播放，以及 `pose:<骨>` 只读通道。
import { useEffect, useState } from 'react';
import type { Clip } from '../../contract/schema/clip.ts';
import { clipAt } from '../../runtime/render.ts';
import { dispatchSession } from './commands.ts';
import type { useStage } from './hooks/useStage.ts';
import type { Shell } from './hooks/useShell.ts';
import { ClipRail } from './ClipRail.tsx';
import { ClipStage } from './ClipStage.tsx';
import { SideColumn } from './side/SideColumn.tsx';
import { TimelineRow } from './side/TimelineRow.tsx';
import { ToolBar } from './ToolBar.tsx';
import { PageOverlays } from '../components/ui/PageOverlays.tsx';
import { gotoPaint } from '../nav.ts';
import { protoOfSelection } from '../lookup.ts';
import { useSubEdit } from './hooks/useSubEdit.ts';
import { subCallbacks } from './docks/sub-callbacks.ts';
import { spansOf } from './spans.ts';
import { useStatus } from './status.ts';
import { textBlocksOf } from '../../runtime/channels.ts';
import { PlaybackOverlay } from './playback/PlaybackOverlay.tsx';

/** 右栏宽度的持久化键：只存这一个数，不进工程文件、不进 store。 */
const SIDE_W_KEY = 'anim.editor.sideW';

const clampSideW = (value: number): number => Math.min(480, Math.max(260, value));

/** 读持久化的宽度：空键 / NaN / 越界 / 非数字一律回默认 308，别让脏值把画布挤没。 */
function readSideW(): number {
  try {
    const raw = localStorage.getItem(SIDE_W_KEY);
    if (raw === null || raw === '') return 308;
    const n = Number(raw);
    return Number.isFinite(n) ? clampSideW(n) : 308;
  } catch {
    return 308;
  }
}

export function Editor({ shell }: { readonly shell: Shell }) {
  const { state, t, playing, selectedId, selection, bid, stage, edits, poses, undo, instances, view, setView, sideOpen, setSideOpen, total } = shell;
  const status = useStatus();
  const cut = cutOf(stage, t);
  // 时间轴的字幕加 / 改（属性面板那份在 SideColumn 里另算）。
  const subEdit = useSubEdit(cut.clipStart);
  const subs = subCallbacks(cut.clip, subEdit);
  // 右栏宽度：长期偏好，进 localStorage（坏值回默认）；时间轴高度是单次工作姿势，保持视图态。
  const [sideW, setSideW] = useState(readSideW);
  const [timelineH, setTimelineH] = useState(200);
  const [playback, setPlayback] = useState(false);
  useEffect(() => {
    try {
      localStorage.setItem(SIDE_W_KEY, String(sideW));
    } catch {
      // 隐私模式写不进就当没存，不影响使用。
    }
  }, [sideW]);
  const beats = stage?.project.beats?.beats ?? [];
  const spans = spansOf(state.scene?.clips ?? []);
  const onSelectBid = (next: string | null) => dispatchSession({ k: 'select.bid', bid: next });
  return (
    <div
      className="shell"
      data-testid="shell"
      data-state="ready"
      data-clips={state.scene?.clips.length ?? 0}
      data-playing={playing ? '1' : '0'}
      data-selected={selectedId ?? ''}
      data-sel-shapes={selection.shapes.length}
      data-side={sideOpen ? view : 'closed'}
      style={{
        gridTemplateColumns: `48px minmax(0, 1fr)${sideOpen ? ` ${sideW}px` : ''}`,
        gridTemplateRows: `var(--h-toolbar) minmax(0, 1fr) ${timelineH}px`,
      }}
    >
      <ClipRail
        view={view}
        open={sideOpen}
        count={state.scene?.prototypes.length ?? 0}
        t={t}
        selectedId={selectedId}
        stage={stage}
        onView={(next) => {
          setView(next);
          setSideOpen(true);
        }}
        onToggle={() => setSideOpen((prev) => !prev)}
      />
      <ToolBar playing={playing} t={t} total={total} onUndo={() => void undo.undo()} status={status} onOpenPlayback={() => setPlayback(true)} />
      <ClipStage
        stage={stage}
        blank={isBlankCut(cut.clip)}
        onPick={() => {
          setView('projects');
          setSideOpen(true);
        }}
        onPaint={() => gotoPaint(t, selectedId, protoOfSelection(stage, t, selectedId))}
      />
      {sideOpen ? <SideColumn shell={shell} onSelectBid={onSelectBid} sideW={sideW} onSideResize={setSideW} /> : null}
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
      {playback ? <PlaybackOverlay onExit={() => setPlayback(false)} /> : null}
      <PageOverlays />
    </div>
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
