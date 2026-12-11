// B3b · 壳：rail | 画布 | 侧板（arch-4 G1 的四层，dock 位在 c 段补）
//
// 壳只做三件事：按 store 分四态、把 stage 交给画布区、把会话命令接到按钮/键盘。
// **不许在这里读写工程数据**：改数值是 c 段坞的事，走 `postDoc`；这里连那个函数都不 import。
import { useEffect } from 'react';
import { clipAt, frameAt } from '../../runtime/render.ts';
import type { Stage } from '../../runtime/render.ts';
import { perf } from '../perf.ts';
import { useSnap } from '../store/useSnap.ts';
import { sceneStore, timelineStore } from './state.ts';
import { dispatchSession, totalDuration } from './commands.ts';
import type { BoneRef, Mode, Selection } from './session.ts';
import { useSceneLoad } from './hooks/useSceneLoad.ts';
import { useStage } from './hooks/useStage.ts';
import { useEditClip } from './hooks/useEditClip.ts';
import { useInstanceOps } from './hooks/useInstanceOps.ts';
import { CanvasArea } from './CanvasArea.tsx';
import { EarlyShell } from './EarlyShell.tsx';
import { DockFrame } from '../components/dock/DockFrame.tsx';
import { Inspector } from './docks/Inspector.tsx';
import { BoneTree } from './docks/BoneTree.tsx';
import { useBoneEdit } from './hooks/useBoneEdit.ts';
import { useBindInstance } from './hooks/useBindInstance.ts';
import { bindsOf } from './patch-bind.ts';
import { findProto } from './lookup.ts';
import { boneTreeOf, parentChoicesOf } from '../../runtime/bones.ts';
import { TimelineDock } from './docks/TimelineDock.tsx';

export function AppShell() {
  perf().renders += 1;
  const state = useSnap(sceneStore, (snapshot) => snapshot);
  const t = useSnap(timelineStore, (snapshot) => snapshot.t);
  const playing = useSnap(timelineStore, (snapshot) => snapshot.playing);
  const selectedId = useSnap(timelineStore, (snapshot) => snapshot.selectedId);
  const mode = useSnap(timelineStore, (snapshot) => snapshot.mode);
  const selection = useSnap(timelineStore, (snapshot) => snapshot.selection);
  const bid = useSnap(timelineStore, (snapshot) => snapshot.bid);
  const bindPick = useSnap(timelineStore, (snapshot) => snapshot.bindPick);
  const stage = useStage(state.scene, state.root);
  const edits = useEditClip();
  const bones = useBoneEdit();
  const binds = useBindInstance();
  const instances = useInstanceOps(stage, state.scene, t);
  useSceneLoad(state.root);
  useKeys(playing);

  if (state.root === null || state.loading || state.error !== null) return <EarlyShell state={state} />;

  return (
    <div
      className="shell"
      data-testid="shell"
      data-state="ready"
      data-clips={state.scene?.clips.length ?? 0}
      data-playing={playing ? '1' : '0'}
      data-selected={selectedId ?? ''}
      data-mode={mode}
      data-sel-shapes={selection.shapes.length}
      data-sel-bones={selection.bones.length}
    >
      <ModeRail mode={mode} />
      <main className="stage">
        {stage === null ? <p className="empty">建素材…</p> : <CanvasArea stage={stage} bind={binds.bind} />}
      </main>
      <SidePanel
        state={state}
        stage={stage}
        t={t}
        playing={playing}
        selectedId={selectedId}
        selectedIds={selection.shapes}
        mode={mode}
        bones={selection.bones}
        onCreate={instances.create}
        status={instances.status}
      />
      <Docks
        stage={stage}
        t={t}
        scene={state.scene}
        selectedId={selectedId}
        selection={selection}
        bid={bid}
        onSelectBid={(next) => dispatchSession({ k: 'select.bid', bid: next })}
        edit={edits.edit}
        status={edits.status}
        boneStatus={selection.bones.length > 0 ? (binds.status ?? bones.status) : bones.status}
        onBone={bones.edit}
        onDelete={instances.remove}
        onGroup={instances.group}
        bindPick={bindPick}
        onBind={() => dispatchSession(bindPick === null ? { k: 'bind.start' } : { k: 'bind.cancel' })}
        onUnbind={unbindAt(stage, t, (clipId, id, bone) => binds.unbind(clipId, id, bone))}
      />
    </div>
  );
}

/** 壳外的三种状态（没有工程 / 正在读 / 读失败）——见 `EarlyShell.tsx`，这里只管把状态递过去。 */
/**
 * 摘绑定（B8c4）：要用"此刻播到的那段"去取 id，所以拿 stage/t 现算一次，
 * 不能把 clip 从壳里闭进来——切段之后闭包里的那段就过期了。
 */
function unbindAt(
  stage: Stage | null,
  t: number,
  unbind: (clipId: string, id: string, bone: string | null) => Promise<boolean>,
): (id: string, bone: string | null) => void {
  return (id, bone) => {
    const now = stage === null ? null : clipAt(stage, t).clip;
    if (now !== null) void unbind(now.id, id, bone);
  };
}

/**
 * 底部坞区（arch-4 G1 的第四层）。
 *
 * 现在只有两个坞，所以壳里直接列出来、由 `DockFrame` 统一标题与折叠；
 * **等第三个坞出现再上登记表**（`defineDock` 已经就位），现在写注册器只是多一层间接。
 */
function Docks({
  stage,
  t,
  scene,
  selectedId,
  selection,
  bid,
  onSelectBid,
  edit,
  status,
  boneStatus,
  onBone,
  onDelete,
  onGroup,
  onUnbind,
  bindPick,
  onBind,
}: {
  stage: ReturnType<typeof useStage>;
  t: number;
  scene: ReturnType<typeof sceneStore.get>['scene'];
  selectedId: string | null;
  selection: Selection;
  bid: string | null;
  onSelectBid: (bid: string | null) => void;
  edit: ReturnType<typeof useEditClip>['edit'];
  status: string | undefined;
  boneStatus: string | undefined;
  onBone: ReturnType<typeof useBoneEdit>['edit'];
  onDelete: (id: string) => void;
  onGroup: (mode: 'group' | 'ungroup') => void;
  onUnbind: (id: string, bone: string | null) => void;
  bindPick: { readonly bones: readonly string[] } | null;
  onBind: () => void;
}) {
  const clip = stage === null ? null : clipAt(stage, t).clip;
  const beats = stage?.project.beats?.beats ?? [];
  // 选中骨 → 它的原型文件与骨长（B7j）：改一根本该只改这一份，找不到就不给控件，
  // 而不是给一个"点了没反应"的输入框。
  const ref = selection.bones[0] ?? null;
  const picked =
    ref === null || stage === null
      ? undefined
      : frameAt(stage, t).instances.find((view) => view.id === ref.instance);
  const found = picked === undefined || scene === null ? null : findProto(scene, picked.proto);
  const node =
    ref === null || found === null ? undefined : boneTreeOf(found.proto).find((item) => item.id === ref.bone);
  // 换父骨的可选项（B8d1）：下拉里不许出现自己与后代，剪枝在 `parentChoicesOf` 里做一次。
  const parent =
    ref === null || found === null ? undefined : parentChoicesOf(boneTreeOf(found.proto), ref.bone);
  return (
    <div
      className="docks"
      data-testid="docks"
    >
      <DockFrame id="props" title="属性">
        <Inspector
          clip={clip}
          instanceId={selectedId}
          bones={selection.bones}
          boneKind={picked?.proto ?? null}
          boneLen={node?.len ?? null}
          boneParent={parent}
          onBone={onBone}
          bid={bid}
          onSelectBid={onSelectBid}
          onEdit={edit}
          status={selection.bones.length > 0 ? (boneStatus ?? status) : status}
          onDelete={onDelete}
          shapes={selection.shapes}
          grouped={selection.shapes.some((id) => scene?.groups.has(id) === true)}
          onGroup={onGroup}
          bindPick={bindPick}
          onBind={onBind}
          bindList={clip === null || selection.shapes.length !== 1 ? [] : bindsOf(clip, selection.shapes[0] ?? '')}
          onUnbind={onUnbind}
        />
      </DockFrame>
      <DockFrame id="timeline" title="时间轴">
        <TimelineDock clip={clip} instanceId={selectedId} beats={beats} onEdit={edit} />
      </DockFrame>
    </div>
  );
}

/** 三态开关（draw 的 对象 / 编辑 / 骨架；这里只搬"有哪三态"，子工具属 B6d）。 */
const MODES = [
  { id: 'object', label: '对象' },
  { id: 'edit', label: '编辑' },
  { id: 'skeleton', label: '骨架' },
] as const satisfies readonly { readonly id: Mode; readonly label: string }[];

/** 左侧模式条：三个按钮各自发一条 `mode` 命令。 */
function ModeRail({ mode }: { readonly mode: Mode }) {
  return (
    <nav className="rail" aria-label="模式">
      {MODES.map((entry) => (
        <button
          key={entry.id}
          type="button"
          data-testid={`mode-${entry.id}`}
          data-on={mode === entry.id ? '1' : '0'}
          onClick={() => dispatchSession({ k: 'mode', mode: entry.id })}
        >
          {entry.label}
        </button>
      ))}
    </nav>
  );
}

/**
 * 空格播放/暂停 + 模式快捷键（draw 的 Tab / Esc / 1 2 3，见 `draw-interact.md` §10）。
 * 快捷键与按钮同源：都走 `dispatchSession`，不是两套逻辑。
 */
function useKeys(playing: boolean): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null;
      if (target !== null && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (event.code === 'Space') {
        event.preventDefault();
        dispatchSession({ k: playing ? 'pause' : 'play' });
        return;
      }
      const map: Record<string, 'tab' | 'escape' | '1' | '2' | '3'> = {
        Tab: 'tab',
        Escape: 'escape',
        Digit1: '1',
        Digit2: '2',
        Digit3: '3',
      };
      const key = map[event.code];
      if (key === undefined) return;
      event.preventDefault();
      dispatchSession({ k: 'key', key });
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [playing]);
}

/**
 * 探针读的四个 `data-*` 就在 `AppShell` 的 JSX 里，**不要搬到 effect 里写**：
 * 声明式属性由 React 算，比"渲染完再 querySelector 改 dataset"少一条真理来源。
 */
function SidePanel({
  state,
  stage,
  t,
  playing,
  selectedId,
  selectedIds,
  mode,
  bones,
  onCreate,
  status,
}: {
  state: ReturnType<typeof sceneStore.get>;
  stage: ReturnType<typeof useStage>;
  t: number;
  playing: boolean;
  selectedId: string | null;
  selectedIds: readonly string[];
  mode: Mode;
  bones: readonly BoneRef[];
  onCreate: (proto: string) => void;
  status: string | undefined;
}) {
  const scene = state.scene;
  const total = totalDuration();
  // 后画的在上层：列表倒序，与画布的点选优先级一致。
  const views = stage === null ? [] : [...frameAt(stage, t).instances].reverse();
  // 骨架树要的原型：选中实例 → 它的 `proto` 名 → 工程里的那份原文。
  const pickedView = views.find((view) => view.id === selectedId);
  const pickedProto =
    pickedView === undefined ? null : ((scene?.prototypes ?? []).find((item) => item.kind === pickedView.proto) ?? null);
  return (
    <aside className="side" aria-label="属性">
      <h2>工程</h2>
      <div>{scene?.project.title ?? '（无标题）'}</div>
      <div className="muted">
        {scene?.clips.length ?? 0} 段 · {scene?.prototypes.length ?? 0} 个原型 · {stage === null ? '建素材…' : '就绪'}
      </div>

      <h2>播放</h2>
      <div className="row">
        <button
          type="button"
          data-testid="play"
          onClick={() => dispatchSession({ k: playing ? 'pause' : 'play' })}
        >
          {playing ? '暂停' : '播放'}
        </button>
        <span className="muted" data-testid="clock">
          {t.toFixed(2)} / {total.toFixed(2)} s
        </span>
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

      <h2>原型</h2>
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

      <h2>实例</h2>
      <ul style={{ listStyle: 'none', padding: 0, margin: 0 }} data-testid="instance-list">
        {views.length === 0 ? <li className="muted">这一帧没有实例</li> : null}
        {views.map((view) => (
          <li key={view.id}>
            <button
              type="button"
              data-testid={`instance-${view.id}`}
              data-on={selectedIds.includes(view.id) ? '1' : '0'}
              style={{ width: '100%', textAlign: 'left', background: selectedIds.includes(view.id) ? '#26262f' : 'transparent', color: 'inherit', border: 0, cursor: 'pointer' }}
              onClick={(event) => dispatchSession({ k: 'select', id: view.id, additive: event.shiftKey })}
            >
              {view.id} <span className="muted">{view.proto}</span>
            </button>
          </li>
        ))}
      </ul>

      {/* 骨架树（B7f，draw 的 "骨架·树" tab）：只在骨架态出现，列出当前选中实例的骨。
          点的是一根骨而不是一个实例——这一态被操作的是骨。 */}
      {mode === 'skeleton' ? (
        <BoneTree
          prototype={pickedProto}
          instanceId={selectedId}
          picked={bones}
          onPick={(instance, bone) => dispatchSession({ k: 'select.bone', id: instance, bone })}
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
    </aside>
  );
}
