// F11-1 · "落结果"那一半：就绪后的整棵树（竖条 / 工具条 / 画布 / 侧栏 / 坞）
//
// `AppShell` 只做四态分派与键盘；取数在 `hooks/useShell.ts`，组合在这里。
// 拆法按 `check-size` 的修法："取数"与"落结果"两段，中间用显式变量（`shell`）交接。
//
// 2026-12-13：剪辑页去掉三态与骨架结构编辑。素材内部（三态、骨树、绑定、权重）回绘画台；
// 这里只剩“一个素材 = 一个实例”的摆位、时间轴、行为、播放，以及 `pose:<骨>` 只读通道。
import type { CSSProperties } from 'react';
import type { Clip } from '../../contract/schema/clip.ts';
import { clipAt, frameAt } from '../../runtime/render.ts';
import { sceneStore } from '../scene-store.ts';
import { dispatchSession } from './commands.ts';
import type { useStage } from './hooks/useStage.ts';
import type { useEditClip } from './hooks/useEditClip.ts';
import type { usePoseEdit } from './hooks/usePoseEdit.ts';
import type { Shell } from './hooks/useShell.ts';
import { CanvasArea } from './CanvasArea.tsx';

import { PropsDock } from './docks/PropsDock.tsx';
import { PoseDock } from './docks/PoseDock.tsx';
import { SidePanel } from './SidePanel.tsx';
import { Rail } from './Rail.tsx';
import { ToolBar } from './ToolBar.tsx';
import { clearRoot } from '../open-project.ts';
import { gotoPaint } from '../nav.ts';
import { findProto, protoOfSelection } from '../lookup.ts';
import { boneTreeOf } from '../../runtime/bones.ts';
import { TimelineFrame } from './docks/TimelineFrame.tsx';
import { useAddBlock } from './hooks/useAddBlock.ts';
import { useSubEdit } from './hooks/useSubEdit.ts';
import { useEditSegment } from './hooks/useEditSegment.ts';
import { subCallbacks } from './docks/sub-callbacks.ts';
import { spansOf } from './spans.ts';
import { useStatus } from './status.ts';
import { textBlocksOf } from '../../runtime/channels.ts';

/** 空段提示的样式：压在画布中央、不挡命中（画布上的点击仍要落到岛上）。 */
const EMPTY_HINT: CSSProperties = {
  position: 'absolute',
  left: '50%',
  top: '50%',
  transform: 'translate(-50%, -50%)',
  margin: 0,
  padding: '10px 14px',
  borderRadius: 8,
  border: '1px dashed #3a3a46',
  background: 'rgba(20,20,26,0.85)',
  color: '#9aa3b2',
  fontSize: 13,
  pointerEvents: 'none',
};

export function Editor({ shell }: { readonly shell: Shell }) {
  const { state, t, playing, selectedId, selection, bid, stage, edits, poses, undo, instances, view, setView, sideOpen, setSideOpen, total } = shell;
  // 段表的两件编辑（加 / 删）不依赖"当前是哪一段"，所以在 `Editor` 里就地取，
  // 不进 `useShell`——那个钩子是"当前段里的事"，段表本身是它上一层。
  const segments = useEditSegment();
  const status = useStatus();
  const cut = cutOf(stage, t);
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
      style={{ gridTemplateColumns: `152px minmax(0, 1fr)${sideOpen ? ' 260px' : ''}` }}
    >
      <Rail
        view={view}
        onView={(next) => {
          setView(next);
          setSideOpen(true);
        }}
        onOpen={() => {
          clearRoot();
          sceneStore.set((prev) => ({ ...prev, root: null }));
        }}
        onPaint={() => gotoPaint(t, selectedId, protoOfSelection(stage, t, selectedId))}
        onToggle={() => setSideOpen((prev) => !prev)}
        open={sideOpen}
        count={state.scene?.prototypes.length ?? 0}
      />
      <ToolBar
        playing={playing}
        t={t}
        total={total}
        onUndo={() => void undo.undo()}
        status={status}
      />
      <main className="stage" style={{ position: 'relative' }}>
        {stage === null ? <p className="empty">建素材…</p> : <CanvasArea stage={stage} />}
        {isBlankCut(cut.clip) ? <p data-testid="stage-empty" style={EMPTY_HINT}>这一段还是空的 —— 右侧「段与素材」里点一个素材，就能在这儿造实例</p> : null}
      </main>
      {sideOpen ? (
        <SidePanel
          state={state}
          stage={stage}
          t={t}
          view={view}
          selectedId={selectedId}
          selectedIds={selection.shapes}
          onCreate={instances.create}
          // 段长写失败的回执也在这条（不然"改段长报错"没人显示）。
          status={status}
          onDuration={edits.setDuration}
          onAddSegment={() => void segments.add()}
          onRemoveSegment={(clipId) => void segments.remove(clipId)}
        />
      ) : null}
      <Docks
        stage={stage}
        t={t}
        scene={state.scene}
        selectedId={selectedId}
        bid={bid}
        onSelectBid={(next) => dispatchSession({ k: 'select.bid', bid: next })}
        edit={edits.edit}
        onAddBlock={edits.add}
        removeBlock={edits.remove}
        clearPose={(clipId) => void edits.clearPose(clipId)}
        onPose={poses.pose}
        poseStatus={poses.status}
        status={status}
        onDelete={instances.remove}
      />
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

/**
 * 底部坞区（arch-4 G1 的第四层）。
 *
 * 现在三个坞，仍由 `DockFrame` 统一标题与折叠；`defineDock` 仍只在真需要动态注册时上。
 */
function Docks({
  stage,
  t,
  scene,
  selectedId,
  bid,
  onSelectBid,
  edit,
  onAddBlock,
  removeBlock,
  clearPose,
  onPose,
  poseStatus,
  status,
  onDelete,
}: {
  stage: ReturnType<typeof useStage>;
  t: number;
  scene: ReturnType<typeof sceneStore.get>['scene'];
  selectedId: string | null;
  bid: string | null;
  onSelectBid: (bid: string | null) => void;
  edit: ReturnType<typeof useEditClip>['edit'];
  onAddBlock: ReturnType<typeof useEditClip>['add'];
  removeBlock: ReturnType<typeof useEditClip>['remove'];
  clearPose: (clipId: string) => void;
  onPose: ReturnType<typeof usePoseEdit>['pose'];
  poseStatus: string | undefined;
  status: string | undefined;
  onDelete: (id: string) => void;
}) {
  const { clip, at, clipStart } = cutOf(stage, t);
  const spans = spansOf(scene?.clips ?? []);
  const beats = stage?.project.beats?.beats ?? [];
  const picked = selectedId === null || stage === null ? undefined : frameAt(stage, t).instances.find((view) => view.id === selectedId);
  const found = picked === undefined || scene === null ? null : findProto(scene, picked.proto);
  const bones = found !== null && found.proto.engine === 'fig' ? boneTreeOf(found.proto) : [];
  const onAdd = useAddBlock(clip, at, picked, onAddBlock, clipStart);
  const subEdit = useSubEdit(clipStart);
  const subs = subCallbacks(clip, subEdit);
  // 字幕的回执与行为块的回执同一个位置显示；两边都有话时，先来的（行为块 / 撤销）优先。
  // 回执只有一份（host/app/status.ts）：字幕、行为块、段、撤销都往那一份里说话。
  const shown = status;
  return (
    <div className="docks" data-testid="docks">
      {/* 时间轴排第一：剪辑页的主线是"看到块 → 拖块 → 播"，坞区又是竖排滚动，
          排在属性下面时它会被推到视野外（2026-12-15 手测发现：得滚动才能看见时间轴）。 */}
      <TimelineFrame clip={clip} instanceId={selectedId} beats={beats} bid={bid} onSelectBid={onSelectBid} onEdit={edit} at={at} clipStart={clipStart} spans={spans} onSubAdd={subs.onSubAdd} onSubPatch={subs.onSubPatch} />
      <PropsDock
        clip={clip}
        instanceId={selectedId}
        bid={bid}
        onSelectBid={onSelectBid}
        onEdit={edit}
        onAdd={onAdd}
        onRemove={(next) => { if (clip !== null) void removeBlock(clip.id, next); }}
        status={shown}
        onDelete={onDelete}
        onSubPatch={subs.onSubPatch}
        onSubRemove={subs.onSubRemove}
        at={at}
      />
      <PoseDock
        clip={clip}
        instanceId={selectedId}
        proto={found?.proto ?? null}
        bones={bones}
        at={at}
        onPose={onPose}
        onClearPose={clearPose}
        onSelectBid={onSelectBid}
        onSeekLocal={(local) => dispatchSession({ k: 'seek', t: clipStart + local })}
        status={poseStatus}
      />
    </div>
  );
}









