// F11-1 · 主侧栏的两种视图（draw 的 `viewProjects` / `viewLayers`）
//
// 从 `AppShell.tsx` 拆出来：壳本体在加"竖条 + 工具条"之后顶到 407 行 / 函数 104 行（硬线 400 / 80）。
// 拆的判据是职责：壳负责"取数 + 四态 + 组合"，侧栏负责"把一段工程排成两列清单"。
import { frameAt } from '../../runtime/render.ts';
import type { sceneStore } from './state.ts';
import { dispatchSession } from './commands.ts';
import type { BoneRef, Mode } from './session.ts';
import type { useStage } from './hooks/useStage.ts';
import { BoneTree } from './docks/BoneTree.tsx';
import type { SideView } from './Rail.tsx';

export function SidePanel({
  state,
  stage,
  t,
  view,
  selectedId,
  selectedIds,
  mode,
  bones,
  onCreate,
  onAddRoot,
  status,
}: {
  readonly state: ReturnType<typeof sceneStore.get>;
  readonly stage: ReturnType<typeof useStage>;
  readonly t: number;
  /** 竖条选的是哪个视图（draw 的 `viewProjects` / `viewLayers`）。 */
  readonly view: SideView;
  readonly selectedId: string | null;
  readonly selectedIds: readonly string[];
  readonly mode: Mode;
  readonly bones: readonly BoneRef[];
  readonly onCreate: (proto: string) => void;
  /** 加根骨（F6）：空骨架时侧栏出"＋ 根骨"，写这份 proto.json。 */
  readonly onAddRoot: (kind: string) => void;
  readonly status: string | undefined;
}) {
  const scene = state.scene;
  // 后画的在上层：列表倒序，与画布的点选优先级一致。
  const views = stage === null ? [] : [...frameAt(stage, t).instances].reverse();
  // 骨架树要的原型：选中实例 → 它的 `proto` 名 → 工程里的那份原文。
  const pickedView = views.find((candidate) => candidate.id === selectedId);
  const pickedProto =
    pickedView === undefined ? null : ((scene?.prototypes ?? []).find((item) => item.kind === pickedView.proto) ?? null);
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
                <li key={clip.id}>
                  <button type="button" onClick={() => dispatchSession({ k: 'seek', t: start })}>
                    {clip.id}
                  </button>{' '}
                  <span className="muted">{clip.duration}s</span>
                </li>
              );
            })}
          </ul>

          <h2>从工程引入素材（点一下 = 在本段造一个实例）</h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }} data-testid="proto-list">
            {(scene?.prototypes ?? []).map((proto) => (
              <button
                key={proto.kind}
                type="button"
                data-testid={`create-${proto.kind}`}
                disabled={stage === null}
                onClick={() => onCreate(proto.kind)}
              >
                ＋ {proto.kind}
              </button>
            ))}
          </div>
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
            {views.map((entry) => {
              const group = scene?.groups.get(entry.id);
              return (
                <li key={entry.id}>
                  <button
                    type="button"
                    data-testid={`instance-${entry.id}`}
                    data-on={selectedIds.includes(entry.id) ? '1' : '0'}
                    style={{ width: '100%', textAlign: 'left', background: selectedIds.includes(entry.id) ? '#26262f' : 'transparent', color: 'inherit', border: 0, cursor: 'pointer' }}
                    onClick={(event) => dispatchSession({ k: 'select', id: entry.id, additive: event.shiftKey })}
                  >
                    {entry.id} <span className="muted">{entry.proto}</span>
                    {group === undefined ? null : <span className="badge">组 {group.length}</span>}
                  </button>
                </li>
              );
            })}
          </ul>

          {/* 骨架树（B7f，draw 的 `dock-rigtree`）：只在骨架态出现，列出当前选中实例的骨。
              点的是一根骨而不是一个实例——这一态被操作的是骨。 */}
          {mode === 'skeleton' ? (
            <BoneTree
              prototype={pickedProto}
              instanceId={selectedId}
              picked={bones}
              onPick={(instance, bone) => dispatchSession({ k: 'select.bone', id: instance, bone })}
              onAddRoot={onAddRoot}
            />
          ) : null}

          <h2>选中</h2>
          {/* 骨架态被选中的是骨，不是实例（B8c1）：显示骨名 + 它属于谁。组是"选中整组"（B8c0），
              只显示第一个会让人以为单选，得把个数报出来。 */}
          <div data-testid="selected">
            {bones.length > 0
              ? `骨 ${bones.map((bone) => bone.bone).join('、')} @ ${bones[0]?.instance ?? ''}`
              : selectedId === null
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
