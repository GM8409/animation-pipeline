// B8k · 编辑态（点 / 边 / 面）的右坞：报"这块有几个点、选了哪个"，并切子态 / 加点方式。
//
// 拖点在画布上；点坞不承担画布命中，也不写盘。边 / 面同样在画布上点选；
// 加点方式照 draw 的 dock：点态「面内加点」，边态「增加中点 / 自由加点」。
//
// 线属性坞分三层视图：主线属性（拓扑动作 + 「加圆角」「细分边」两个入口）→
// 圆角 / 细分子面板（各自底部「应用」「取消」）；无论应用还是取消都回到主线属性坞。
import { useEffect, useState } from 'react';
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
  const [edgePane, setEdgePane] = useState<EdgePane>('main');
  const [facePane, setFacePane] = useState<FacePane>('main');
  const [triDensity, setTriDensity] = useState(4);
  const [triEntry, setTriEntry] = useState<Shape | null>(null);
  const [pickedEdges, setPickedEdges] = useState<readonly (readonly [number, number])[]>([]);
  const [entryShape, setEntryShape] = useState<Shape | null>(null);
  // 换部件 / 切点线面态时回到主线网，不把子面板状态带到另一块几何上。
  useEffect(() => {
    setEdgePane('main');
    setFacePane('main');
    setTriEntry(null);
    setPickedEdges([]);
    setEntryShape(null);
  }, [found.path, part, editSub]);
  const target = part === null || found.proto.engine !== 'fig' ? undefined : found.proto.parts.find((item) => item.id === part);
  const shape: Shape | undefined = target !== undefined && partAbilitiesOf(target).geometry ? (target.paint as Shape) : undefined;
  const count = shape?.points?.length ?? 0;
  const faceTotal = shape?.faces?.length ?? 0;
  const add = (mode: PaintAddMode): void => props.onAddMode(addMode === mode ? null : mode);
  // 已选 / 总数（draw 的「已选 n / m」）：多选时不给这条就成了盲选。
  const pane: EdgePane = editSub === 'edge' && shape !== undefined && pickedEdges.length > 0 ? edgePane : 'main';
  const edgeTotal = shape === undefined ? 0 : shapeEdges(shape).length;
  const shownEdgeTotal = pane === 'subdivide' && entryShape !== null ? shapeEdges(entryShape).length : edgeTotal;
  const pickedPoints = [...new Set(points ?? [point, point2].filter((item): item is number => item !== null))];
  const picked = editSub === 'point' ? pickedPoints.length
    : editSub === 'edge' ? edges.length
      : faces.length;
  const total = editSub === 'point' ? count : editSub === 'edge' ? edgeTotal : faceTotal;
  const unit = editSub === 'point' ? '点' : editSub === 'edge' ? '边' : '面';
  const faceOpen = editSub === 'face' && shape !== undefined && facePane === 'tri';
  const scope = `${found.path}:${part ?? ''}`;
  const title = faceOpen ? '三角化' : pane === 'fillet' ? '圆角' : pane === 'subdivide' ? '细分边' : TITLE[editSub];
  const openTri = (): void => {
    if (shape === undefined) return;
    const density = triDensity;
    setTriEntry(shape);
    setFacePane('tri');
    // 已是三角面就直接展示现状，不立刻重算；调密度时再从当前边界重建。
    if (!isTriangleMeshOf(shape.faces)) void props.onTriangulateLive?.(density, shape);
  };
  const openPane = (next: 'fillet' | 'subdivide'): void => {
    if (edges.length === 0 || shape === undefined) return;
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
    setEdgePane(next);
  };
  return (
    <DockFrame id={`edit-${editSub}`} title={title}>
      {target === undefined ? (
        <p className="note">先在对象态选一块部件，再切「编辑」。</p>
      ) : count === 0 ? (
        <p className="note">这块没有最终点集（紧凑矩形或 path）：先展开成 points 才能编辑。</p>
      ) : pane !== 'main' && shape !== undefined ? (
        <>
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
                setEdgePane('main');
              }}
              onCancel={() => {
                props.onFilletCancel?.();
                props.onEdgesChange?.(pickedEdges);
                setEdgePane('main');
              }}
            />
          ) : (
            <EdgeSubdivide
              onChange={(nextN) => props.onSubdivideLive?.(pickedEdges, nextN, entryShape ?? undefined)}
              onApply={() => {
                props.onSubdivideEnd?.();
                setEdgePane('main');
              }}
              onCancel={() => {
                props.onSubdivideCancel?.();
                props.onEdgesChange?.(pickedEdges);
                setEdgePane('main');
              }}
            />
          )}
        </>
      ) : faceOpen && shape !== undefined ? (
        <FaceTriangulate
          shape={shape}
          density={triDensity}
          onDensity={(next) => {
            setTriDensity(next);
            void props.onTriangulateLive?.(next, triEntry ?? shape);
          }}
          onApply={() => {
            props.onTriangulateEnd?.();
            setFacePane('main');
          }}
          onCancel={() => {
            props.onTriangulateCancel?.();
            setFacePane('main');
          }}
        />
      ) : (
        <>
          <p className="note" data-testid="edit-selected-count">
            已选 {picked} / {total} {unit}
          </p>
          <p className="note" data-testid="paint-edit-summary">
            {editSummaryOf({ name: target.name ?? target.id, count, faceTotal, editSub, point, point2, points: pickedPoints, edges, faces })}
          </p>
          {/* 引力场不再挂在这里：它是一张独立的坞（`FieldDock`，draw 的 `#dock-field`），
              否则开引力场时「点属性」被互斥顶掉，半径滑杆也跟着消失。 */}
          {/* 外壳不能再是 `.row`（draw 的 `.row` 是「52px 标签 + 值」的一行，拿来装按钮
              会让按钮完全脱离 `.btns` 皮肤）。Actions 自己按语义分行带 `.btns`。 */}
          <div>
            {editSub === 'point' ? (
              <PointActions point={point} point2={point2} points={pickedPoints} count={count} addMode={addMode} add={add} onConnect={props.onConnect} onDelete={(indices) => props.onDeletePoints?.(indices)} />
            ) : editSub === 'edge' ? (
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
            ) : (
              <FaceActions
                shape={shape}
                faces={faces}
                faceTotal={faceTotal}
                texture={shape?.texture}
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
            )}
          </div>
          <details className="dock-sect paint-help" data-testid="paint-edit-help">
            <summary>帮助</summary>
            <p className="note">
              {editHintOf(editSub, addMode)}
            </p>
          </details>
        </>
      )}
    </DockFrame>
  );
}