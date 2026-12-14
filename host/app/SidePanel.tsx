// F11-1 · 主侧栏的两种视图（draw 的 `viewProjects` / `viewLayers`）
//
// 2026-12-13：剪辑页侧栏只列工程 / 段 / 素材 / 本段实例。骨树、加根骨、组徽标全部移除：
// 一个素材进入剪辑页就是一个实例，素材内部结构不在这里展开。
import { frameAt } from '../../runtime/render.ts';
import type { sceneStore } from './state.ts';
import { dispatchSession } from './commands.ts';
import type { useStage } from './hooks/useStage.ts';
import type { SideView } from './Rail.tsx';
import { SegmentRow } from './docks/SegmentRow.tsx';
import { ProtoPicker } from './docks/ProtoPicker.tsx';

export function SidePanel({
  state,
  stage,
  t,
  view,
  selectedId,
  selectedIds,
  onCreate,
  status,
  onDuration,
}: {
  readonly state: ReturnType<typeof sceneStore.get>;
  readonly stage: ReturnType<typeof useStage>;
  readonly t: number;
  /** 竖条选的是哪个视图（draw 的 `viewProjects` / `viewLayers`）。 */
  readonly view: SideView;
  readonly selectedId: string | null;
  readonly selectedIds: readonly string[];
  readonly onCreate: (proto: string) => void;
  readonly status: string | undefined;
  /** 改段长（剪辑页才有）；不给就把段长当只读显示（绘画台没有段）。 */
  readonly onDuration?: (clipId: string, duration: number) => void;
}) {
  const scene = state.scene;
  // 后画的在上层：列表倒序，与画布的点选优先级一致。
  const views = stage === null ? [] : [...frameAt(stage, t).instances].reverse();
  return (
    <aside className="side" aria-label={view === 'projects' ? '素材' : '图层'} data-view={view}>
      {view === 'projects' ? (
        <>
          <h2>工程</h2>
          <div>{scene?.project.title ?? '（无标题）'}</div>
          <div className="muted">
            {scene?.clips.length ?? 0} 段 · {scene?.prototypes.length ?? 0} 个素材 · {stage === null ? '建素材…' : '就绪'}
          </div>

          <h2>段</h2>
          <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {(scene?.clips ?? []).map((clip, index) => {
              const start = (scene?.clips ?? []).slice(0, index).reduce((sum, item) => sum + item.duration, 0);
              return (
                <SegmentRow
                  key={clip.id}
                  id={clip.id}
                  duration={clip.duration}
                  onJump={() => dispatchSession({ k: 'seek', t: start })}
                  onDuration={onDuration === undefined ? undefined : (next) => onDuration(clip.id, next)}
                />
              );
            })}
          </ul>

          <ProtoPicker prototypes={scene?.prototypes ?? []} disabled={stage === null} onCreate={onCreate} />
          {status === undefined ? null : (
            <p className="muted" data-testid="instance-status">
              {status}
            </p>
          )}
        </>
      ) : (
        <>
          <h2>图层（本段）</h2>
          <ul style={{ listStyle: 'none', padding: 0, margin: 0 }} data-testid="instance-list">
            {views.length === 0 ? <li className="muted">这一帧没有实例</li> : null}
            {views.map((entry) => (
              <li key={entry.id}>
                <button
                  type="button"
                  data-testid={`instance-${entry.id}`}
                  data-on={selectedIds.includes(entry.id) ? '1' : '0'}
                  style={{ width: '100%', textAlign: 'left', background: selectedIds.includes(entry.id) ? '#26262f' : 'transparent', color: 'inherit', border: 0, cursor: 'pointer' }}
                  onClick={(event) => dispatchSession({ k: 'select', id: entry.id, additive: event.shiftKey })}
                >
                  {entry.id} <span className="muted">{entry.proto}</span>
                </button>
              </li>
            ))}
          </ul>

          <h2>选中</h2>
          <div data-testid="selected">
            {selectedId === null
              ? '（点画布上的实例）'
              : selectedIds.length > 1
                ? `${selectedId} 等 ${selectedIds.length} 个`
                : selectedId}
          </div>
        </>
      )}
    </aside>
  );
}
