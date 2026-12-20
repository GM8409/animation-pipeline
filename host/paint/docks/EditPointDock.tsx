// B8k · 编辑态（点 / 边 / 面）的右坞：报"这块有几个点、选了哪个"，并切子态 / 加点方式。
//
// 拖点在画布上；点坞不承担画布命中，也不写盘。边 / 面同样在画布上点选；
// 加点方式照 draw 的 dock：点态「面内加点」，边态「增加中点 / 自由加点」。
//
// 线属性坞分三层视图：主线属性（拓扑动作 + 「加圆角」「细分边」两个入口）→
// 圆角 / 细分子面板（各自底部「应用」「取消」）；无论应用还是取消都回到主线属性坞。
import { useState } from 'react';
import type { ReactNode } from 'react';
import { shapeEdges } from '../../../runtime/interpreters/fig-topo.ts';
import { DockFrame } from '../../components/dock/DockFrame.tsx';
import { EdgeActions, FaceActions, PointActions } from './EditPointActions.tsx';
import { FaceTriangulate } from './FaceTriangulate.tsx';
import { EdgeSubdivide } from './EdgeSubdivide.tsx';
import { FilletControls } from './FilletControls.tsx';
import { isTriangleMeshOf } from '../../../runtime/interpreters/fig-mesh.ts';
import { partAbilitiesOf } from '../../../runtime/interpreters/part-kind.ts';
import { editHintOf, editSummaryOf, hasEdgeCorner } from './edit-point-dock-model.ts';
import type { EditPointDockProps, Shape } from './edit-point-dock-model.ts';
import type { PaintAddMode, PaintEditSub } from '../canvas/paint-points.ts';

export type { PaintSubdivide, Shape } from './edit-point-dock-model.ts';

const TITLE: Record<PaintEditSub, string> = { point: '点属性', edge: '线属性', face: '面属性', bone: '骨属性' };
type EdgePane = 'main' | 'fillet' | 'subdivide';
type FacePane = 'main' | 'tri';

export function EditPointDock(props: EditPointDockProps) {
  const { found, part, point, point2 = null, points, editSub, edges = [], faces = [], addMode } = props;
  // 三角化密度是跨部件 / 子态保留的参数；其余子面板状态随部件 / 子态重置（由子组件 key 承担）。
  const [triDensity, setTriDensity] = useState(4);
  const target = part === null || found.proto.engine !== 'fig' ? undefined : found.proto.parts.find((item) => item.id === part);
  const shape: Shape | undefined = target !== undefined && partAbilitiesOf(target).geometry ? (target.paint as Shape) : undefined;
  const count = shape?.points?.length ?? 0;
  if (target === undefined) {
    return (
      <DockFrame id={`edit-${editSub}`} title={TITLE[editSub]}>
        <p className="note">先在对象态选一块部件，再切「编辑」。</p>
      </DockFrame>
    );
  }
  if (shape === undefined || count === 0) {
    return (
      <DockFrame id={`edit-${editSub}`} title={TITLE[editSub]}>
        <p className="note">这块没有最终点集（紧凑矩形或 path）：先展开成 points 才能编辑。</p>
      </DockFrame>
    );
  }
  const faceTotal = shape.faces?.length ?? 0;
  const pickedPoints = [...new Set(points ?? [point, point2].filter((item): item is number => item !== null))];
  const summary = editSummaryOf({ name: target.name ?? target.id, count, faceTotal, editSub, point, point2, points: pickedPoints, edges, faces });
  const hint = editHintOf(editSub, addMode);
  const add = (mode: PaintAddMode): void => props.onAddMode(addMode === mode ? null : mode);
  const scope = `${found.path}:${part ?? ''}`;
  if (editSub === 'edge') {
    return <EdgeDock key={scope} props={props} shape={shape} summary={summary} hint={hint} scope={scope} add={add} />;
  }
  if (editSub === 'face') {
    return (
      <FaceDock
        key={scope}
        props={props}
        shape={shape}
        faceTotal={faceTotal}
        summary={summary}
        hint={hint}
        scope={scope}
        triDensity={triDensity}
        onTriDensity={setTriDensity}
      />
    );
  }
  return <PointDock props={props} point={point} point2={point2} pickedPoints={pickedPoints} count={count} summary={summary} hint={hint} add={add} />;
}

/** 点属性主视图：只剩点主面板，不再被边 / 面子面板状态和路由包着。 */
function PointDock({ props, point, point2, pickedPoints, count, summary, hint, add }: {
  readonly props: EditPointDockProps;
  readonly point: number | null;
  readonly point2: number | null;
  readonly pickedPoints: readonly number[];
  readonly count: number;
  readonly summary: string;
  readonly hint: string;
  readonly add: (mode: PaintAddMode) => void;
}) {
  return (
    <DockFrame id={`edit-${props.editSub}`} title={TITLE[props.editSub]}>
      <EditMainBody countText={`已选 ${pickedPoints.length} / ${count} 点`} summary={summary} hint={hint}>
        <PointActions
          point={point}
          point2={point2}
          points={pickedPoints}
          count={count}
          addMode={props.addMode}
          add={add}
          onConnect={props.onConnect}
          onDelete={(indices) => props.onDeletePoints?.(indices)}
        />
      </EditMainBody>
    </DockFrame>
  );
}

/** 线属性子流程：自己持有子面板 / 冻结边 / 细分基准，主视图与圆角 / 细分都在这一支里收口。 */
function EdgeDock({ props, shape, summary, hint, scope, add }: {
  readonly props: EditPointDockProps;
  readonly shape: Shape;
  readonly summary: string;
  readonly hint: string;
  readonly scope: string;
  readonly add: (mode: PaintAddMode) => void;
}) {
  const { editSub, edges = [], addMode } = props;
  const [pane, setPane] = useState<EdgePane>('main');
  const [pickedEdges, setPickedEdges] = useState<readonly (readonly [number, number])[]>([]);
  const [entryShape, setEntryShape] = useState<Shape | null>(null);
  const edgeTotal = shapeEdges(shape).length;
  const shownEdgeTotal = pane === 'subdivide' && entryShape !== null ? shapeEdges(entryShape).length : edgeTotal;
  const close = (): void => setPane('main');
  const openPane = (next: 'fillet' | 'subdivide'): void => {
    if (edges.length === 0) return;
    if (next === 'fillet' && !hasEdgeCorner(edges)) return;
    const frozen = edges.map(([a, b]) => [a, b] as const);
    setPickedEdges(frozen);
    if (next === 'subdivide') {
      // 点「细分边」立即按默认细分数（4）落下第一版，后续改细分数从这份基准实时重刷。
      setEntryShape(shape);
      props.onSubdivideLive?.(frozen, 4, shape);
    } else {
      setEntryShape(null);
    }
    setPane(next);
  };
  if (pane === 'main') {
    return (
      <DockFrame id={`edit-${editSub}`} title={TITLE[editSub]}>
        <EditMainBody countText={`已选 ${edges.length} / ${edgeTotal} 边`} summary={summary} hint={hint}>
          <EdgeActions
            edges={edges}
            addMode={addMode}
            add={add}
            onOpenFillet={() => openPane('fillet')}
            onOpenSubdivide={() => openPane('subdivide')}
            onHoleCut={props.onHoleCut}
            onDissolveEdges={props.onDissolveEdges}
            onDeleteEdge={props.onDeleteEdge}
            onEdgePointsDelete={props.onEdgePointsDelete}
            onFillEdges={props.onFillEdges}
          />
        </EditMainBody>
      </DockFrame>
    );
  }
  return (
    <EdgeSubPane
      pane={pane}
      shape={shape}
      edges={edges}
      pickedEdges={pickedEdges}
      entryShape={entryShape}
      shownEdgeTotal={shownEdgeTotal}
      scope={scope}
      props={props}
      onClose={close}
    />
  );
}

/** 圆角 / 细分子面板：只负责把已冻结的边和基准接到子控件，应用 / 取消后交由线上层收口。 */
function EdgeSubPane({ pane, shape, edges, pickedEdges, entryShape, shownEdgeTotal, scope, props, onClose }: {
  readonly pane: 'fillet' | 'subdivide';
  readonly shape: Shape;
  readonly edges: readonly (readonly [number, number])[];
  readonly pickedEdges: readonly (readonly [number, number])[];
  readonly entryShape: Shape | null;
  readonly shownEdgeTotal: number;
  readonly scope: string;
  readonly props: EditPointDockProps;
  readonly onClose: () => void;
}) {
  return (
    <DockFrame id={`edit-${props.editSub}`} title={pane === 'fillet' ? '圆角' : '细分边'}>
      <p className="note" data-testid="edit-selected-count">
        已选 {pickedEdges.length} / {shownEdgeTotal} 边
      </p>
      {pane === 'fillet' ? (
        <FilletControls
          shape={shape}
          edges={edges}
          disabled={pickedEdges.length === 0}
          scope={scope}
          sessions={props.filletSessions}
          onRun={(pct, segs, from, used) => props.onFilletEdges?.(used?.edges ?? pickedEdges, pct, segs, from)}
          onApply={() => {
            props.onFilletEnd?.();
            onClose();
          }}
          onCancel={() => {
            props.onFilletCancel?.();
            props.onEdgesChange?.(pickedEdges);
            onClose();
          }}
        />
      ) : (
        <EdgeSubdivide
          onChange={(nextN) => props.onSubdivideLive?.(pickedEdges, nextN, entryShape ?? undefined)}
          onApply={() => {
            props.onSubdivideEnd?.();
            onClose();
          }}
          onCancel={() => {
            props.onSubdivideCancel?.();
            props.onEdgesChange?.(pickedEdges);
            onClose();
          }}
        />
      )}
    </DockFrame>
  );
}

/** 面属性子流程：主操作区与三角化子面板共用一个「是否在三角化」状态；密度由外层保留。 */
function FaceDock({ props, shape, faceTotal, summary, hint, scope, triDensity, onTriDensity }: {
  readonly props: EditPointDockProps;
  readonly shape: Shape;
  readonly faceTotal: number;
  readonly summary: string;
  readonly hint: string;
  readonly scope: string;
  readonly triDensity: number;
  readonly onTriDensity: (next: number) => void;
}) {
  const { editSub, faces = [] } = props;
  const [pane, setPane] = useState<FacePane>('main');
  const [triEntry, setTriEntry] = useState<Shape | null>(null);
  const openTri = (): void => {
    const density = triDensity;
    setTriEntry(shape);
    setPane('tri');
    // 已是三角面就直接展示现状，不立刻重算；调密度时再从当前边界重建。
    if (!isTriangleMeshOf(shape.faces)) void props.onTriangulateLive?.(density, shape);
  };
  if (pane === 'tri') {
    return (
      <DockFrame id={`edit-${editSub}`} title="三角化">
        <FaceTriangulate
          shape={shape}
          density={triDensity}
          onDensity={(next) => {
            onTriDensity(next);
            void props.onTriangulateLive?.(next, triEntry ?? shape);
          }}
          onApply={() => {
            props.onTriangulateEnd?.();
            setPane('main');
          }}
          onCancel={() => {
            props.onTriangulateCancel?.();
            setPane('main');
          }}
        />
      </DockFrame>
    );
  }
  return (
    <DockFrame id={`edit-${editSub}`} title={TITLE[editSub]}>
      <EditMainBody countText={`已选 ${faces.length} / ${faceTotal} 面`} summary={summary} hint={hint}>
        <FaceActions
          shape={shape}
          faces={faces}
          faceTotal={faceTotal}
          texture={shape.texture}
          refReady={props.refReady}
          onOpenTri={openTri}
          onExtractTexture={props.onExtractTexture}
          onClearTexture={props.onClearTexture}
          onDeleteFace={props.onDeleteFace}
          onDeleteFaceClean={props.onDeleteFaceClean}
          onMeltFace={props.onMeltFace}
          onDissolveFace={props.onDissolveFace}
          onSplitFace={props.onSplitFace}
          onFilletFaces={props.onFilletFaces}
          onFilletEnd={props.onFilletEnd}
          scope={scope}
          sessions={props.filletSessions}
        />
      </EditMainBody>
    </DockFrame>
  );
}

/** 点 / 线 / 面三个主视图共用的骨架：已选计数、摘要、动作区、可折叠帮助。 */
function EditMainBody({ countText, summary, hint, children }: {
  readonly countText: string;
  readonly summary: string;
  readonly hint: string;
  readonly children: ReactNode;
}) {
  return (
    <>
      <p className="note" data-testid="edit-selected-count">{countText}</p>
      <p className="note" data-testid="paint-edit-summary">{summary}</p>
      {/* 引力场不再挂在这里：它是一张独立的坞（`FieldDock`，draw 的 `#dock-field`），
          否则开引力场时「点属性」被互斥顶掉，半径滑杆也跟着消失。 */}
      {/* 外壳不能再是 `.row`（draw 的 `.row` 是「52px 标签 + 值」的一行，拿来装按钮
          会让按钮完全脱离 `.btns` 皮肤）。Actions 自己按语义分行带 `.btns`。 */}
      <div>{children}</div>
      <details className="dock-sect paint-help" data-testid="paint-edit-help">
        <summary>帮助</summary>
        <p className="note">{hint}</p>
      </details>
    </>
  );
}