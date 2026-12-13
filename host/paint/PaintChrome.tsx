// B8e · 绘画台的壳零件：竖条 / 工具条 / 骨坞
//
// 从 `PaintShell.tsx` 拆出来的理由与剪辑页一样（`check-size` 的函数 80 行硬线）：
// 取数留在壳里，落结果按块拆开。三段都只吃 props，不读 store。
import type { BoneEdit, BoneNode } from '../../runtime/bones.ts';
import { partBindsOf } from '../../runtime/bones.ts';
import type { ReactNode } from 'react';
import type { Box } from '../../contract/types.ts';
import type { Prototype } from '../../contract/schema/prototype.ts';
import { DockFrame } from '../components/dock/DockFrame.tsx';
import { RigDock, SkeletonPoseDock, SkeletonTabs, SkeletonTreeDock } from './docks/SkeletonDocks.tsx';
import { boneDiagOf } from '../../runtime/interpreters/fig-bind.ts';
import { DEFAULT_WEIGHT_MARKS } from './canvas/paint-weight-marks.ts';
import type { PaintWeightMarks } from './canvas/paint-weight-marks.ts';
import { ProjectModal } from '../app/ProjectModal.tsx';
import { PaintCanvas } from './canvas/PaintCanvas.tsx';
import { PartBox } from './canvas/PartBox.tsx';
import type { PartStyle } from './canvas/PartBox.tsx';
import { EditPointDock } from './docks/EditPointDock.tsx';
import { isPaintPart } from './canvas/paint-scene.ts';
import type { PaintSubdivide, Shape } from './docks/EditPointDock.tsx';
import { CreateDock, BrushPanel } from './docks/CreateDock.tsx';
import { ViewDock } from './docks/ViewDock.tsx';
import type { PaintShow } from './docks/ViewDock.tsx';
import type { PaintAddMode, PaintEditSub } from './canvas/paint-points.ts';
import type { CreateOptions, PaintCreateTool } from './ops/paint-create.ts';
import type { PaintPolicy } from './ops/paint-policy.ts';


export type PaintView = 'assets' | 'layers';

export { PaintPicker, PaintRail, PaintStatusBar, PaintToolbar } from './docks/PaintRailBar.tsx';

export { PaintStage } from './canvas/PaintStage.tsx';

export function PaintDocks({
  found, node, tree, bone, part, skeleton, policy,
  layer = null,
  edit = false, editSub = 'point', addMode = null, point = null, point2 = null, edges = [], faces = [],
  skeletonTab = 'pose', onSkeletonTab = () => undefined, onEnterBone = () => undefined,
  pose = {}, onResetPose = () => undefined,
  weightDock = null,
  selectionDock = null,
  refDock = null,
  logDock = null,
  weightMarks = DEFAULT_WEIGHT_MARKS,  ik = null, ikOn = true, onSetIk = () => undefined, onClearIk = () => undefined, onToggleIk = () => undefined,
  createTool = null, createOpts,
  show = { grid: true, axes: true, others: true, solid: false, log: false }, onShow = () => undefined,
  onTool = () => undefined, onCreateOpt,
  hasPending = false, bonePending = false, pendingName = null, onFinishCreate = () => undefined, onCancelCreate = () => undefined,
  onAddMode, onConnect, onPick, onBone, onPickPart,
  onBox, onRadius, onStyle, onAddRoot, onAlpha, onAlphaEnd,
  onRename = () => undefined, onDeletePart = () => undefined, onHoleCut, onSubdivide, onFillEdges, onDissolveEdges, onEdgePointsDelete, onUnbind, onBindPart,
  onFilletEdges, onFilletFaces, onFilletEnd, onDeleteFace, onDeleteFaceClean, onMeltFace, onDissolveFace, onSplitFace,
  facePick = null, onSplitFacePick,
  brush, onBrushFinish, field = null,
}: {
  readonly found: { readonly proto: Prototype; readonly path: string } | null;
  readonly node: BoneNode | null;
  readonly tree: readonly BoneNode[];
  readonly bone: string | null;
  /** 当前会话层；创建几何时落这一层。 */
  readonly layer?: string | null;
  /** 对象态选中的部件（`null` = 没选）。 */
  readonly part: string | null;
  readonly skeleton: boolean;
  readonly policy: PaintPolicy;
  readonly edit?: boolean;
  readonly editSub?: PaintEditSub;
  readonly skeletonTab?: 'tree' | 'pose';
  readonly onSkeletonTab?: (next: 'tree' | 'pose') => void;
  readonly onEnterBone?: () => void;
  readonly pose?: Readonly<Record<string, number>>;
  readonly onResetPose?: () => void;
  /** 编辑 · 骨架的归点坞；由 `PaintShell` 组装，避免这里再长一段 props。 */
  readonly weightDock?: ReactNode;
  /** 多选时的「选中」坞；非空时不再显示单块「实例属性」。 */
  readonly selectionDock?: ReactNode;
  /** 参考图（M3-09）：由 `PaintRight` 组装成节点递进来，坞只管摆位置。 */
  readonly refDock?: ReactNode;
  /** 日志（M3-10）：同上，显隐由 `show.log` 决定。 */
  readonly logDock?: ReactNode;
  /** 骨架姿态的缓冲 / 前置轮廓开关；与归点坞共用同一份会话状态。 */
  readonly weightMarks?: PaintWeightMarks;
  readonly ik?: readonly string[] | null;
  readonly ikOn?: boolean;
  readonly onSetIk?: () => void;
  readonly onClearIk?: () => void;
  readonly onToggleIk?: () => void;
  readonly addMode?: PaintAddMode | null;
  readonly point?: number | null;
  readonly point2?: number | null;
  readonly edges?: readonly (readonly [number, number])[];
  readonly faces?: readonly number[];
  readonly createTool?: PaintCreateTool | null;
  readonly createOpts?: CreateOptions;
  readonly show?: PaintShow;
  readonly onShow?: (next: PaintShow) => void;
  readonly onTool?: (tool: PaintCreateTool | null) => void;
  readonly onCreateOpt?: (next: CreateOptions) => void;
  readonly hasPending?: boolean;
  readonly bonePending?: boolean;
  readonly pendingName?: string | null;
  readonly onFinishCreate?: () => void;
  readonly onCancelCreate?: () => void;
  readonly onAddMode?: (next: PaintAddMode | null) => void;
  readonly onConnect?: (a: number, b: number) => void;
  readonly onHoleCut?: () => void;
  /** 边细分（M1-01）：段数 n + 可选基准快照。 */
  readonly onSubdivide?: PaintSubdivide;
  /** 从选中独立边围面（M1-02）。 */
  readonly onFillEdges?: () => void;
  /** 融并选中边（M1-03）。 */
  readonly onDissolveEdges?: () => void;
  /** 删边 + 两端点（M1-04）。 */
  readonly onEdgePointsDelete?: () => void;
  /** 边圆角（M1-05）：实时滑块，`from` 是会话基准快照。 */
  readonly onFilletEdges?: (edges: readonly (readonly [number, number])[], pct: number, segs: number, from?: Shape) => void;
  /** 面圆角（M1-06）。 */
  readonly onFilletFaces?: (faces: readonly number[], pct: number, segs: number, from?: Shape) => void;
  /** 结束圆角会话（「应用」）。 */
  readonly onFilletEnd?: () => void;
  /** 两档删面（M1-07）：删除整面 / 删面清边。 */
  readonly onDeleteFace?: () => void;
  readonly onDeleteFaceClean?: () => void;
  readonly onMeltFace?: () => void;
  readonly onDissolveFace?: () => void;
  readonly onSplitFace?: () => void;
  /** 对象态拆面拾取（M1-09 · E11）：当前在拾取哪块实例的面。 */
  readonly facePick?: string | null;
  readonly onSplitFacePick?: (part: string) => void;
  /** 手绘会话（M2-01）：转给创建坞的画笔按钮组。 */
  readonly brush?: import('./docks/CreateDock.tsx').BrushDock;
  readonly onBrushFinish?: () => void;
  /** 引力场（M2-04）：坞里的开关与半径。 */
  readonly field?: { readonly on: boolean; readonly r: number; readonly toggle: () => void; readonly setR: (next: number) => void } | null;
  /** 在骨架树里点一根骨（与画布上点骨同一条：只改选中，不写盘）。 */
  readonly onPick: (bone: string) => void;
  readonly onBone: (path: string, change: BoneEdit) => void;
  readonly onBindPart: (part: string, bone: string | null) => void;
  readonly onPickPart: (part: string | null) => void;
  readonly onBox: (part: string, box: Box) => void;
  readonly onRadius: (part: string, radius: number) => void;
  readonly onStyle: (part: string, style: PartStyle) => void;
  /** 素材自带透明度（M3-07）：拖动只预览，松手写一次。 */
  readonly onAlpha?: (part: string, alpha: number) => void;
  readonly onAlphaEnd?: (part: string, alpha: number) => void;
  readonly onAddRoot?: () => void;
  readonly onRename?: (part: string, name: string | null) => void;
  readonly onDeletePart?: (part: string) => void;
  /** 解除某块实例的全部绑定（实例属性的「解除」，draw `#unbindBtn`）。 */
  readonly onUnbind?: (part: string) => void;
}) {
  if (found === null) {
    return (
      <aside className="docks" data-testid="paint-dock" data-mode="none">
        <p className="empty" style={{ padding: 12 }}>
          先选一份素材（这个工程还没有素材时，竖条「＋ 新建素材」建一份）。
        </p>
      </aside>
    );
  }
  const actions = policy.actions;
  // 骨诊断：选中一根骨时算"挂了几块零件、共多少点"（draw 的 `#boneDiag`，只读）。
  const boneDiag = node === null || found.proto.engine !== 'fig' ? null : boneDiagOf(found.proto, node.id).text;
  // 绑定列表（draw J6/J10/K7）：一份素材的部件与各自的骨，骨坞 / 姿态坞共用同一份。
  const partRows = partBindsOf(found.proto);
  // 手绘实例没有点 / 线 / 面：编辑态只给画笔（续画）与盒子 / 圆角 / 画法。
  const paintPart = isPaintPart(found, part);
  return (
    <aside className="docks" data-testid="paint-dock" data-mode={skeleton ? 'skeleton' : edit ? 'edit' : 'object'}>
      {edit && editSub !== 'bone' && !paintPart ? (
        <EditPointDock found={found} part={part} point={point} point2={point2} editSub={editSub} edges={edges} faces={faces} addMode={addMode} onAddMode={onAddMode ?? (() => undefined)} onConnect={onConnect} onHoleCut={onHoleCut} onSubdivide={onSubdivide} onFillEdges={onFillEdges} onDissolveEdges={onDissolveEdges} onEdgePointsDelete={onEdgePointsDelete} onFilletEdges={onFilletEdges} onFilletFaces={onFilletFaces} onFilletEnd={onFilletEnd} onDeleteFace={onDeleteFace} onDeleteFaceClean={onDeleteFaceClean} onMeltFace={onMeltFace} onDissolveFace={onDissolveFace} onSplitFace={onSplitFace} field={field} />
      ) : null}
      {edit && part !== null && brush !== undefined ? (
        <DockFrame id="edit-brush" title="手绘">
          <BrushPanel brush={brush} onFinish={onBrushFinish ?? (() => undefined)} />
          <p className="muted" style={{ margin: '4px 0 0' }}>
            {paintPart ? '手绘实例：继续画会追加到这一件（点 / 线 / 面不适用）。' : '几何实例：继续画会作为笔迹挂在它上面。'}
          </p>
        </DockFrame>
      ) : null}
      {selectionDock}
      {skeleton || edit || hasPending || selectionDock !== null ? null : (
        <DockFrame id="shape" title="实例属性">
          <ul className="paint-list" data-testid="paint-part-list">
            {found.proto.engine === 'fig'
              ? found.proto.parts.map((item) => (
                  <li key={item.id}>
                    <button type="button" data-testid={`dock-part-${item.id}`} data-on={item.id === part ? '1' : '0'} onClick={() => onPickPart(item.id)}>
                      {item.name ?? item.id}
                      <span className="badge">{item.paint.type}</span>
                    </button>
                  </li>
                ))
              : null}
          </ul>
          {found.proto.engine === 'fig' && found.proto.parts.length === 0 ? (
            <p className="muted" style={{ margin: '6px 0 0' }}>
              空白素材：没有部件可改。加骨在骨架姿态「进入骨架编辑」；加部件属绘画工具组，未做。
            </p>
          ) : part === null ? (
            <p className="muted" style={{ margin: '6px 0 0' }}>
              点画布上的一块部件（或上面一行）：改它的盒（点集会跟着缩放）。
            </p>
          ) : (
            <PartBox found={found} part={part} onBox={onBox} onRadius={onRadius} onStyle={onStyle} onAlpha={onAlpha} onAlphaEnd={onAlphaEnd} onRename={onRename} onDelete={onDeletePart} onUnbind={onUnbind} deleteAction={actions.deleteSelection} facePick={facePick} onSplitFacePick={onSplitFacePick} />
          )}
        </DockFrame>
      )}
      {skeleton ? <SkeletonTabs tab={skeletonTab} onTab={onSkeletonTab} /> : null}
      {skeleton && skeletonTab === 'tree' ? (
        <SkeletonTreeDock tree={tree} bone={bone} onPick={onPick} />
      ) : null}
      {edit && editSub === 'bone' ? <SkeletonTreeDock tree={tree} bone={bone} onPick={onPick} /> : null}
      {skeleton && skeletonTab === 'pose' ? <SkeletonPoseDock tree={tree} node={node} pose={pose} ik={ik} ikOn={ikOn} showBuffer={weightMarks.showBuffer} showPreOutline={weightMarks.showPreOutline} onShowBuffer={weightMarks.onShowBuffer} onShowPreOutline={weightMarks.onShowPreOutline} onReset={onResetPose} onSetIk={onSetIk} onClearIk={onClearIk} onToggleIk={onToggleIk} onEnterBone={onEnterBone} bone={bone} path={found.path} parts={partRows} onBindPart={onBindPart === undefined ? undefined : (path, id, next) => onBindPart(id, next)} /> : null}
      {edit && editSub === 'bone' ? (
        <RigDock
          path={found.path}
          tree={tree}
          node={node}
          onBone={onBone}
          onAddRoot={onAddRoot}
          addChildAction={actions.addChild}
          deleteBoneAction={actions.deleteBone}
          diag={boneDiag}
          parts={partRows}
          onBindPart={onBindPart === undefined ? undefined : (path, id, next) => onBindPart(id, next)}
        />
      ) : null}
      {edit && editSub === 'bone' ? weightDock : null}
      {skeleton || edit ? null : (
        <CreateDock
          createTool={createTool}
          createOpts={createOpts}
          onTool={onTool}
          onOpt={onCreateOpt}
          hasPending={hasPending}
          bonePending={bonePending}
          pendingName={pendingName}
          onFinish={onFinishCreate}
          onCancel={onCancelCreate}
          shapeAction={actions.createShape}
          boneAction={actions.createBoneChain}
          brush={brush}
          onBrushFinish={onBrushFinish}
        />
      )}
      {refDock}
      {show.log ? logDock : null}
      {edit ? null : <ViewDock show={show} onShow={onShow} />}
    </aside>
  );
}






