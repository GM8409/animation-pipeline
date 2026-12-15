// 右栏整列：上面是「工程 / 图层」两个视图（`SidePanel` 原样），下面常驻「属性 / 姿态通道」两节。
//
// 为什么属性 / 姿态不做成第三个视图：冒烟与探针靠 `props-dock` / `pose-channels` 常驻 DOM
// （切到图层页也要能选中实例改块、写姿态），分视图会卸载，那些判据就找不到节点了。
// 装配（选中实例的 proto / 骨树、加一块、段表增删、字幕回调）从 `Editor` 的 `Docks` 搬过来；
// `Editor` 只摆块，不再知道这些胶水。
import { clipAt, frameAt } from '../../../runtime/render.ts';
import { findProto } from '../../lookup.ts';
import { boneTreeOf } from '../../../runtime/bones.ts';
import { dispatchSession } from '../commands.ts';
import type { Shell } from '../hooks/useShell.ts';
import { SidePanel } from '../SidePanel.tsx';
import { PropsDock } from '../docks/PropsDock.tsx';
import { PoseDock } from '../docks/PoseDock.tsx';
import { useAddBlock } from '../hooks/useAddBlock.ts';
import { useEditSegment } from '../hooks/useEditSegment.ts';
import { useSubEdit } from '../hooks/useSubEdit.ts';
import { subCallbacks } from '../docks/sub-callbacks.ts';
import { useStatus } from '../status.ts';
import { SizeGrip } from './SizeGrip.tsx';

export interface SideColumnProps {
  readonly shell: Shell;
  readonly onSelectBid: (bid: string | null) => void;
  readonly sideW: number;
  readonly onSideResize: (next: number) => void;
}

export function SideColumn({ shell, onSelectBid, sideW, onSideResize }: SideColumnProps) {
  const { state, stage, t, selectedId, view, selection, instances, bid, edits, poses } = shell;
  // 属性坞里那句"已写入 / 已加一块"（`props-status`）——坞内回执，跟顶条那条不是一回事：
  // 顶条（ToolBar 的 `instance-status`）说"刚才发生了什么"，这句贴在属性坞里说"这一块刚落成什么样"，
  // 只有选中了块才出现。2026-12-15 晚去重时删的是"段与素材"页那条 `instance-status`，不是这条。
  const status = useStatus();
  const at = stage === null ? 0 : clipAt(stage, t).local;
  const clip = stage === null ? null : clipAt(stage, t).clip;
  const clipStart = t - at;
  // 段表增删是"当前段之上"的事，壳里就地取，不进 useShell。
  const segments = useEditSegment();
  // 字幕回调：属性面板的改 / 删一句（时间轴的加一句在壳里另算一份）。
  const subEdit = useSubEdit(clipStart);
  const subs = subCallbacks(clip, subEdit);
  // 选中实例吃的那份素材：姿态通道只对 fig 出骨树；没选中就是 null。
  const picked = selectedId === null || stage === null ? undefined : frameAt(stage, t).instances.find((item) => item.id === selectedId);
  const found = picked === undefined || state.scene === null ? null : findProto(state.scene, picked.proto);
  const bones = found !== null && found.proto.engine === 'fig' ? boneTreeOf(found.proto) : [];
  const onAdd = useAddBlock(clip, at, picked, edits.add, clipStart);

  return (
    <div className="side-column" data-testid="side-column">
      <SizeGrip orientation="col" size={sideW} min={260} max={480} onResize={onSideResize} testId="side-grip" />
      <SidePanel
        state={state}
        stage={stage}
        t={t}
        view={view}
        selectedId={selectedId}
        selectedIds={selection.shapes}
        onCreate={instances.create}
        onDuration={edits.setDuration}
        onAddSegment={() => void segments.add()}
        onRemoveSegment={(clipId) => void segments.remove(clipId)}
      />
      <div className="docks" data-testid="docks">
        <PropsDock
          clip={clip}
          instanceId={selectedId}
          bid={bid}
          onSelectBid={onSelectBid}
          onEdit={edits.edit}
          onAdd={onAdd}
          onRemove={(next) => {
            if (clip !== null) void edits.remove(clip.id, next);
          }}
          onDelete={shell.instances.remove}
          status={status}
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
          onPose={poses.pose}
          onClearPose={(clipId) => void edits.clearPose(clipId)}
          onSelectBid={onSelectBid}
          onSeekLocal={(local) => dispatchSession({ k: 'seek', t: clipStart + local })}
          status={poses.status}
        />
      </div>
    </div>
  );
}
