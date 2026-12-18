// B8e · 绘画台：**这份素材**的台面（draw 原样的那一半），不知道"段 / 时间轴 / 播放 / 实例"。
// 素材 = 本工程里的一份原型（`proto.json`），每份素材自己一张骨；一工程多素材由**选择**解决。
// 剪辑从工程拿素材、按 `pose:<骨>` 编排，是另一页（用户第 4 次讲的职责线）。
import { useEffect, useRef } from 'react';
import type { CSSProperties } from 'react';
import { useSnap } from '../store/useSnap.ts';
import { sceneStore } from '../scene-store.ts';
import { useSceneLoad } from '../app/hooks/useSceneLoad.ts';
import { stagePropsOf } from './canvas/paint-stage-props.ts';
import { ProjectModal } from '../app/ProjectModal.tsx';
import { dispatchSession } from '../app/commands.ts';
import { PaintDocks, PaintLayoutChrome, PaintPicker, PaintRail, PaintStage, PaintStatusBar, PaintToolbar } from './PaintChrome.tsx';
import { PageOverlays } from '../components/ui/PageOverlays.tsx';
import { docksPropsOf } from './docks/paint-right-props.tsx';
import { PaintSideBlock } from './docks/PaintSideBlock.tsx';
import { usePaintRail } from './hooks/use-paint-layout.ts';
import { useDocksTop } from './hooks/useDocksTop.ts';
import { useDockLayout } from './docks/dock-layout.ts';
import type { PaintDockLayout } from './docks/dock-layout.ts';
import { offToolsOnClose } from './docks/dock-close.ts';
import { useDockEvents } from './docks/dock-events.ts';
import { DockMenu } from './docks/DockMenu.tsx';
import { hintOf, statusOf } from './ops/paint-status.ts';
import { isPaintPart } from './canvas/paint-scene.ts';
import { usePaintLab } from './hooks/usePaintLab.ts';
import { ClipArea } from './clip/ClipArea.tsx';
import { ClipRight } from './clip/ClipRight.tsx';
import { usePaintClip } from './clip/usePaintClip.ts';
import { usePaintState } from './hooks/usePaintState.ts';
import type { PaintState } from './hooks/usePaintState.ts';
export type { PaintState };

export function PaintShell() {
  const state = useSnap(sceneStore, (snapshot) => snapshot);
  useSceneLoad(state.root);
  const hasRoot = state.root !== null && !state.loading && state.error === null;
  return hasRoot ? <PaintBody key={state.root} /> : <PaintEarly />;
}

/**
 * 没有工程 / 正在读 / 读失败。没有工程时给的是**同一个路径面板**（打开 / 新建），
 * 不是一句"URL 带 ?root="——draw 的 `railNew` 就是"新建工程 = 建一份素材"，
 * 这里如果只剩一个死说明，竖条上的"新建…/打开…"就没有落点。
 */
function PaintEarly() {
  const state = useSnap(sceneStore, (snapshot) => snapshot);
  if (state.root === null) {
    return (
      <div className="shell" data-testid="paint-shell" data-state="no-root">
        <ProjectModal root={null} onOpen={(root) => sceneStore.set((prev) => ({ ...prev, root }))} />
      </div>
    );
  }
  return (
    <div className="shell" data-testid="paint-shell" data-state={state.loading ? 'loading' : 'error'}>
      <main>{state.loading ? `读取 ${state.root} …` : `读不进来：${state.error}`}</main>
    </div>
  );
}

/**
 * 台面本体：把 `usePaintState` 那一包交给竖条 / 工具条 / 画布 / 坞 / 侧栏 / 路径面板。
 * 快捷键与按钮同源：Tab 对象↔编辑，Esc 逐级退，1 进编辑（draw 的 Tab / Esc / 1/2/3，见 draw-interact §10）。
 */
function PaintBody() {
  const paint = usePaintState();
  const rail = usePaintRail();
  const wrapRef = useRef<HTMLDivElement | null>(null);
  useDocksTop(wrapRef);
  const clip = usePaintClip(paint);
  const {
    area, setArea, timelineH, clipDocks, activeClipId, activeEnteredId, selectedInstanceId, setEnteredClipId,
    pickClip, enterClip, exitClip, selectInstance, clearInstance,
  } = clip;
  const docks = useDockLayout();
  useDockEvents(docks, {
    mode: paint.mode,
    editSub: paint.editSub,
    skeletonTab: paint.skeletonTab,
    part: paint.part,
    point: paint.point,
    edgeCount: paint.edges.length,
    faceCount: paint.faces.length,
    partCount: paint.selParts.length,
    boneCount: paint.selBones.length,
    fieldOn: paint.fieldOn,
    createOpen: paint.createOpen,
    createTool: paint.createTool,
    createPending: paint.pending !== null,
    // 手绘坞：编辑态要求"选中有落点的部件"且笔/橡皮开着；对象态只要笔开着（画完新建一件）。
    // 原来这里比的是 `createTool === 'brush'`——`PaintCreateTool` 里没有 'brush'，那个比较恒 false，
    // 笔刷坞在编辑态其实一直没被这条打开过。
    brushOn: paint.brush !== undefined && (paint.mode !== 'edit' || paint.part !== null) && (paint.brush.active || paint.brush.eraseActive),
    weightOn: paint.weight.active,
  });
  const { view, setView, open, setOpen, bone, part, selParts, selBones, mode, setMode, skeleton, edit, editSub, setEditSub, fit, scene, policy, bindPick, superPick, draftStatus, draftDirty, commitDraft, cancelDraft, addMode, undo, undoStatus, undoBusy, pending, boneChain, pull, pullMsg } = paint;
  const { current, total } = scene;
  // M3-10 日志：状态栏每出一条新话就记一条（失败句自动带 bad 标记，这里只递文案）。
  const statusText = draftStatus ?? (boneChain.count > 0 ? `骨链：${boneChain.count} 点 · 未保存（完成才写盘）` : pending !== null ? `已生成「${pending.part.name ?? pending.id}」 · 未保存（完成才写盘）` : draftDirty ? '编辑中 · 未保存（点「完成」才写盘）' : (undoStatus ?? pullMsg ?? paint.createNote ?? statusOf(paint)));
  const pushLog = paint.log.push;
  // 写盘那句话在 `useBoneEdit` 里更细（"已删部件 board"），状态栏只显示兜底文案；
  // 两处都递进来，日志才看得出"这一步到底写了什么"。
  const detail = paint.bones.status;
  useEffect(() => { pushLog(statusText); }, [statusText, pushLog]);
  useEffect(() => { if (detail !== undefined) pushLog(detail); }, [detail, pushLog]);
  usePaintLab(paint, docks);
  return (
    <div
      ref={wrapRef}
      className="wrap studio"
      data-testid="paint-shell"
      data-state="ready"
      data-kind={current ?? ''}
      data-bone={bone ?? ''}
      data-part={part ?? ''}
      data-mode={mode}
      data-area={area}
      style={{ '--paint-timeline-h': `${area === 'clip' && clipDocks.isOpen('timeline') ? timelineH : 0}px` } as CSSProperties}
      data-side={open ? view : 'closed'}
      data-tree={open ? 'on' : 'off'}
    >
      {/* 布局照搬 draw：.leftdock（rail + 左侧副栏）| main（画布 + 浮动工具条）| .docks（右侧坞列）。
          不用 grid，宽度全交给 draw 的 CSS。
          两块侧栏各自能收：主侧栏 `.rail-mini`（52px 图标条）、副侧栏 `.panel-closed`
          （滑到 rail 底下、让出 292px 给画布）——这两个 class 都是 draw 的，样式一行没改。 */}
      <div className={`leftdock${rail.mini ? ' rail-mini' : ''}${open ? '' : ' panel-closed'}`} data-rail={rail.mini ? 'mini' : 'full'}>
        <PaintRail
          open={open}
          view={view}
          area={area}
          count={total}
          mini={rail.mini}
          onView={(next) => {
            if (next === 'clips') {
              setArea('clip');
              setView('clips');
              setOpen(true);
              setEnteredClipId(null);
              return;
            }
            // 离开剪辑区先停下播放：回来时不会带着后台时钟跑。
            dispatchSession({ k: 'pause' });
            setArea('paint');
            setView(next);
            setOpen(true);
          }}
          onToggleRail={rail.toggleMini}
          onClip={() => {
            // 不再跳旧剪辑页 URL：就在绘画台里切出一块空白画布。
            setArea('clip');
            setOpen(false);
          }}
          onClips={() => {
            setArea('clip');
            setView('clips');
            setOpen(true);
            setEnteredClipId(null);
          }}
          onNewProject={() => paint.setPicker('new')}
          onOpenProject={() => paint.setPicker('open')}
        />
        <PaintLayoutChrome />
        <PaintSideBlock
          paint={paint}
          currentClipId={activeClipId}
          enteredClipId={activeEnteredId}
          onPickClip={pickClip}
          onEnterClip={enterClip}
          onExitClip={exitClip}
          selectedInstanceId={selectedInstanceId}
          onSelectInstance={selectInstance}
          onClearInstance={clearInstance}
        />
      </div>
      <main id="cvBox" data-area={area}>
        {area === 'paint' ? (
          <>
            <PaintToolbar
          dockMenu={
            <DockMenu
              layout={docks}
              state={{
                mode,
                editSub,
                skeletonTab: paint.skeletonTab,
                part,
                paintPart: isPaintPart(scene.found, part),
                selParts: selParts.length,
                selBones: selBones.length,
                hasPending: pending !== null,
              }}
              onClosed={(id) => {
                // 关面板 = 退工具（draw closeDock 的联动，见 docks/dock-close.ts；坞头 × 同一条）
                offToolsOnClose(paint, id);
              }}
            />
          }
          skeleton={skeleton}
          edit={edit}
          createTool={paint.createTool}
          createOn={paint.createOpen}
          onCreate={() => {
            paint.brush.exit();
            paint.toggleCreate();
          }}
          onSelect={() => {
            // 手绘和选择互斥：离开手绘时自动保存本批笔迹，之后可用橡皮继续擦。
            paint.brush.exit();
            if (paint.createOpen || paint.createTool !== null) paint.exitCreate();
            if (paint.fieldOn) paint.setFieldOn(false);
            if (paint.bindPick) paint.toggleBind();
          }}
          fieldOn={paint.fieldOn}
          onField={() => {
            // 守卫：编辑态点 / 线 / 面都允许切引力场；离开编辑或进骨架由迁移表 cancel-field 统一收尾。
            if (paint.edit && paint.editSub !== 'bone') {
              paint.brush.exit();
              paint.setFieldOn(!paint.fieldOn);
            }
          }}
          weight={paint.weight}
          brushOn={paint.brush.active || paint.brush.eraseActive}
          brushTarget={paint.brush.dock.target}
          onBrush={() => paint.brush.dock.toggle()}
          skeletonTab={paint.skeletonTab}
          onSkeletonTab={paint.setSkeletonTab}
          current={current}
          part={part}
          selected={selParts.length + selBones.length}
          editSub={editSub}
          onSub={setEditSub}
          onSkeleton={(next) => {
            paint.brush.exit();
            setMode(next ? 'skeleton' : 'object');
          }}
          onEdit={(next) => {
            paint.brush.exit();
            setMode(next ? 'edit' : 'object');
          }}
          editAction={policy.actions.enterEdit}
          onFit={fit}
          bindPick={bindPick}
          bindAction={policy.actions.bind}
          onBind={() => {
            paint.brush.exit();
            paint.toggleBind();
          }}
          dirty={draftDirty}
          onDone={commitDraft}
          onCancel={cancelDraft}
          onUndo={undo}
          onRedo={paint.redo}
          canUndo={paint.canUndo}
          canRedo={paint.canRedo}
          undoBusy={undoBusy}
          subLocked={isPaintPart(scene.found, part)}
        />
        <PaintStageBlock paint={paint} />
            <PaintStatusBar hint={hintOf(mode, editSub, addMode, bindPick, superPick, pull !== null, paint.bindPickMode)} status={statusText} />
          </>
        ) : (
          <ClipArea paint={paint} clip={clip} />
        )}
      </main>
      {area === 'paint' ? (
        <PaintRight paint={paint} docks={docks} />
      ) : (
        <ClipRight paint={paint} clip={clip} />
      )}
      <PageOverlays />
    </div>
  );
}

/** 画布这一块：props 的拼装搬到 `paint-stage-props.ts`，这里只负责挂上去。 */
function PaintStageBlock({ paint }: { readonly paint: PaintState }) {
  return <PaintStage {...stagePropsOf(paint)} pullMode={paint.pull !== null} onPullPart={paint.pullPart} />;
}

/** 右侧三块（坞 / 侧栏 / 路径面板）。
 *
 * P2：坞的 40 多条 props → `docks/paint-right-props.tsx` 的 `docksPropsOf()`，
 * 侧栏 → `docks/PaintSideBlock.tsx`。这里只剩"挂三块"。 */
function PaintRight({ paint, docks }: { readonly paint: PaintState; readonly docks: PaintDockLayout }) {
  const { picker, setPicker, openProject } = paint;
  return (
    <>
      <PaintDocks {...docksPropsOf(paint, docks)} onCloseDock={(id) => offToolsOnClose(paint, id)} />
      {picker === null ? null : (
        <PaintPicker mode={picker} root={paint.state.root} onDone={openProject} onClose={() => setPicker(null)} />
      )}
    </>
  );
}
