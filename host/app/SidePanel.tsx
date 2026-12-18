// F11-1 · 左侧副栏的内容：段 / 素材（layers 视图改名后的「素材」清单）
//
// 2026-12-13：剪辑页侧栏只列段 / 素材 / 本段实例。骨树、加根骨、组徽标全部移除：
// 一个素材进入剪辑页就是一个实例，素材内部结构不在这里展开。
//
// 2026-12-17：双层侧栏。这里只出 `.panel-body` 里的内容，外框在 `ClipSide.tsx`。
// 2026-12-17 晚：竖条「层」改名「素材」——一个清单既列本段实例（层级），也列可添加的素材；
// 段页只留段表。
import { frameAt } from '@runtime/render.ts';
import type { sceneStore } from '@app/scene-store.ts';
import { dispatchSession } from '@app/commands.ts';
import type { useStage } from '@app/hooks/useStage.ts';
import type { SideView } from '@app/Rail.tsx';
import { gotoPaint } from '@host/nav.ts';
import { SegmentList } from '@app/docks/SegmentList.tsx';

export function SidePanel({
  state,
  stage,
  t,
  view,
  selectedId,
  selectedIds,
  onCreate,
  onDuration,
  onAddSegment,
  onRemoveSegment,
}: {
  readonly state: ReturnType<typeof sceneStore.get>;
  readonly stage: ReturnType<typeof useStage>;
  readonly t: number;
  /** 竖条选的是哪个视图（draw 的 `viewProjects` / `viewLayers`）。 */
  readonly view: SideView;
  readonly selectedId: string | null;
  readonly selectedIds: readonly string[];
  readonly onCreate: (proto: string) => void;
  /** 改段长（剪辑页才有）；不给就把段长当只读显示（绘画台没有段）。 */
  readonly onDuration?: (clipId: string, duration: number) => void;
  /** 加一段 / 删一段（剪辑页才有）。 */
  readonly onAddSegment?: () => void;
  readonly onRemoveSegment?: (clipId: string) => void;
}) {
  const scene = state.scene;
  // 后画的在上层：列表倒序，与画布的点选优先级一致。
  const views = stage === null ? [] : [...frameAt(stage, t).instances].reverse();
  if (view === 'projects') {
    return (
      <>
        {/* 不列工程：整个 app 不出现工程清单，工程只以文件夹形式出现（新建 / 打开都在竖条上）。
            段页只回答一件事：现在有哪几段。 */}
        <h2>段</h2>
        <SegmentList
          clips={scene?.clips ?? []}
          onJump={(start) => dispatchSession({ k: 'seek', t: start })}
          onDuration={onDuration}
          onAdd={onAddSegment}
          onRemove={onRemoveSegment}
          canRemove={(scene?.clips.length ?? 0) > 1}
        />
      </>
    );
  }
  return (
    <>
      {/* 素材清单：上半是这一段的实例（层级，点一行选中），下半是工程里的素材（点 ＋ 在本段造实例）。
          两类行同一个 `.list`，不拆成两个清单。 */}
      <h2>素材</h2>
      <ul className="list" data-testid="instance-list">
        {views.length === 0 ? <li className="muted">这一帧没有实例</li> : null}
        {views.map((entry) => (
          <li key={entry.id}>
            <button
              type="button"
              className={`srow${selectedIds.includes(entry.id) ? ' on' : ''}`}
              data-testid={`instance-${entry.id}`}
              data-on={selectedIds.includes(entry.id) ? '1' : '0'}
              onClick={(event) => dispatchSession({ k: 'select', id: entry.id, additive: event.shiftKey })}
            >
              {entry.id} <span className="muted">{entry.proto}</span>
            </button>
          </li>
        ))}
        {(scene?.prototypes ?? []).map((proto) => (
          <li key={`add-${proto.kind}`}>
            <button
              type="button"
              className="srow clip-asset-add"
              data-testid={`create-${proto.kind}`}
              disabled={stage === null}
              title={`点一下在本段造一个 ${proto.kind} 实例`}
              onClick={() => onCreate(proto.kind)}
            >
              <span className="clip-asset-plus" aria-hidden="true">＋</span>
              {proto.kind}
              <span className="muted">
                {proto.engine === 'fig' ? `${proto.parts.length} 部件 · ${proto.bones.length} 骨` : proto.engine}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="layer-head"><span>素材入口</span></div>
      <div className="btns">
        <button type="button" data-testid="new-proto" onClick={() => gotoPaint(t, null, null)}>
          从绘画台新建素材
        </button>
      </div>
      <p className="note">位图 / 视频素材要等原型契约（schema）扩出对应类型才能导入；现在素材都在绘画台里做。</p>
      <h2>选中</h2>
      <div data-testid="selected" className="note">
        {selectedId === null
          ? '（点画布上的实例）'
          : selectedIds.length > 1
            ? `${selectedId} 等 ${selectedIds.length} 个`
            : selectedId}
      </div>
    </>
  );
}