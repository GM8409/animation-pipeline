// B8e · 绘画台：**这份素材**的台面（draw 原样的那一半），不知道"段 / 时间轴 / 播放 / 实例"。
// 素材 = 本工程里的一份原型（`proto.json`），每份素材自己一张骨；一工程多素材由**选择**解决。
// 剪辑从工程拿素材、按 `pose:<骨>` 编排，是另一页（用户第 4 次讲的职责线）。
import { useEffect, useRef } from 'react';
import type { CSSProperties } from 'react';
import { useSnap } from '../store/useSnap.ts';
import { sceneStore } from '../scene-store.ts';
import { useSceneLoad } from '../app/hooks/useSceneLoad.ts';
import { stagePropsOf } from './canvas/paint-stage-props.ts';
import { PaintDocks, PaintStage, PaintStatusBar, PaintToolbar } from './PaintChrome.tsx';
import { PageOverlays } from '../components/ui/PageOverlays.tsx';
import { docksPropsOf } from './docks/paint-right-props.tsx';
import { PaintSideBlock } from './docks/PaintSideBlock.tsx';
import { useDocksTop } from './hooks/useDocksTop.ts';
import { useDockLayout } from './docks/dock-layout.ts';
import type { PaintDockId, PaintDockLayout } from './docks/dock-layout.ts';
import { useDockEvents } from './docks/dock-events.ts';
import { DockMenu } from './docks/DockMenu.tsx';
import { hintOf, statusOf } from './ops/paint-status.ts';
import { hasPartBrushEdit, hasPartGeometry } from './canvas/paint-scene.ts';
import { usePaintLab } from './hooks/usePaintLab.ts';
import { usePaintState } from './hooks/usePaintState.ts';
import type { PaintState } from './hooks/usePaintState.ts';
export type { PaintState };

// 关坞 = 退对应工具。draw `closeDock`（dockRegistry.js:164）里的一串联动，
// 本页有对应工具的是这两条：引力场面板就是它的开关；创建坞关掉 = 退出创建（类型与待定件一起收，
// draw 那边是 `cancelPending()`）。
//
// 「视图」菜单把勾去掉、坞头 × 两处都走这一条，别让两边行为分叉。
function offToolsOnClose(paint: Pick<PaintState, 'setFieldOn' | 'exitCreate' | 'brush' | 'weight'>, id: PaintDockId): void {
  if (id === 'field') paint.setFieldOn(false);
  if (id === 'create') paint.exitCreate();
  if (id === 'brush') {
    const { on, eraser, toggle, setEraser } = paint.brush.dock;
    if (eraser !== 'off') setEraser('off');
    else if (on) toggle();
  }
  if ((id === 'weight' || id === 'rig') && paint.weight.active) paint.weight.toggle();
}

export function PaintShell() {
  const state = useSnap(sceneStore, (snapshot) => snapshot);
  useSceneLoad(state.root);
  const hasRoot = state.root !== null && !state.loading && state.error === null;
  return hasRoot ? <PaintArea key={state.root} /> : <PaintEarly />;
}

/**
 * 没有工程 / 正在读 / 读失败。工程打开与新建统一走顶栏「工程」dock → 全局 modal；
 * 这里只留一句占位提示（首屏没有工程时 AppShell 会直接弹 modal 盖在上面）。
 */
export function PaintEarly() {
  const state = useSnap(sceneStore, (snapshot) => snapshot);
  if (state.root === null) {
    return (
      <div className="shell" data-testid="paint-shell" data-state="no-root">
        <main className="anim-empty">还没有打开工程：点左上角「工程」打开或新建工程。</main>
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
 * 台面本体：把 `usePaintState` 那一包交给唯一左侧栏 / 工具条 / 画布 / 右侧坞。
 * 快捷键与按钮同源：Tab 对象↔编辑，Esc 逐级退，1 进编辑（draw 的 Tab / Esc / 1/2/3，见 draw-interact §10）。
 *
 * 导出给 `AppShell`：区域切换只换这一块，读盘（`/scene`）在壳里做一次。
 */
export function PaintArea() {
  const paint = usePaintState();
  const wrapRef = useRef<HTMLDivElement | null>(null);
  useDocksTop(wrapRef);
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
  const { view, open, setOpen, bone, part, selParts, selBones, mode, setMode, skeleton, edit, editSub, setEditSub, fit, scene, policy, bindPick, superPick, draftStatus, draftDirty, commitDraft, cancelDraft, addMode, undo, undoStatus, undoBusy, pending, boneChain, pull, pullMsg } = paint;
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
      data-area="paint"
      data-side={open ? view : 'closed'}
      data-tree={open ? 'on' : 'off'}
      data-resizing={paint.sideW.dragging ? '1' : undefined}
    >
      {/* 版面：唯一左侧栏（素材 → 图层）| main（画布 + 浮动工具条）| .docks（右侧坞列）。
          取消旧左竖条：工程级动作收进顶栏「工程」dock，素材与图层合并成一栏钻取。
          左栏右缘 6px 把手拖动改宽（夹在 240–640，到最小停住不收起），宽度沿用 --side-w 供收起位移复用。 */}
      <div
        className={open ? 'leftdock' : 'leftdock panel-closed'}
        style={{ '--side-w': `${paint.sideW.width}px` } as CSSProperties}
      >
        <PaintSideBlock paint={paint} />
        {open ? (
          <div
            className="paint-side-resize"
            data-testid="paint-side-resize"
            role="separator"
            aria-orientation="vertical"
            aria-label="调整侧栏宽度"
            title="拖动调整侧栏宽度"
            onPointerDown={paint.sideW.onGripDown}
          />
        ) : null}
      </div>
      <main id="cvBox" data-area="paint">
        <button
          type="button"
          className="paint-side-reopen"
          data-testid="paint-side-open"
          title="展开侧栏（Ctrl+B）"
          onClick={() => setOpen(true)}
        >
          侧栏 <span aria-hidden="true">›</span>
        </button>
        <PaintToolbar
          dockMenu={
            <DockMenu
              layout={docks}
              state={{
                mode,
                editSub,
                skeletonTab: paint.skeletonTab,
                part,
                partGeometry: hasPartGeometry(scene.found, part),
                partBrushEdit: hasPartBrushEdit(scene.found, part),
                selParts: selParts.length,
                selBones: selBones.length,
                hasPending: pending !== null,
              }}
              onClosed={(id) => {
                // 关面板 = 退工具（draw closeDock 的联动，见文件顶部 offToolsOnClose；坞头 × 同一条）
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
          subLocked={part !== null && !hasPartGeometry(scene.found, part)}
        />
        <PaintStageBlock paint={paint} />
        <PaintStatusBar hint={hintOf(mode, editSub, addMode, bindPick, superPick, pull !== null, paint.bindPickMode)} status={statusText} />
      </main>
      <PaintRight paint={paint} docks={docks} />
      <PageOverlays />
    </div>
  );
}

/** 画布这一块：props 的拼装搬到 `paint-stage-props.ts`，这里只负责挂上去。 */
function PaintStageBlock({ paint }: { readonly paint: PaintState }) {
  return <PaintStage {...stagePropsOf(paint)} pullMode={paint.pull !== null} onPullPart={paint.pullPart} />;
}

/** 右侧坞列（工程 modal 已上移到 AppShell 全局层，不再挂在这里）。 */
function PaintRight({ paint, docks }: { readonly paint: PaintState; readonly docks: PaintDockLayout }) {
  return <PaintDocks {...docksPropsOf(paint, docks)} onCloseDock={(id) => offToolsOnClose(paint, id)} />;
}
