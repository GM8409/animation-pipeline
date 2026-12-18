// B8k · 编辑态（点 / 边 / 面）的右坞：报"这块有几个点、选了哪个"，并切子态 / 加点方式。
//
// 拖点在画布上；点坞不承担画布命中，也不写盘。边 / 面同样在画布上点选；
// 加点方式照 draw 的 dock：点态「面内加点」，边态「增加中点 / 自由加点」。
//
// P2：类型与三段纯文字 → `edit-point-dock-model.ts`；三排按钮 + 引力场 → `EditPointActions.tsx`；
// 圆角 / 细分各自成文件。这里只剩"取几何 → 判能编辑吗 → 挑一排按钮"。
import { shapeEdges } from '../../../runtime/interpreters/fig-topo.ts';
import { DockFrame } from '../../components/dock/DockFrame.tsx';
import { EdgeActions, FaceActions, PointActions } from './EditPointActions.tsx';
import { editHintOf, editSummaryOf } from './edit-point-dock-model.ts';
import type { EditPointDockProps, Shape } from './edit-point-dock-model.ts';
import type { PaintAddMode, PaintEditSub } from '../canvas/paint-points.ts';

export type { PaintSubdivide, Shape } from './edit-point-dock-model.ts';

const TITLE: Record<PaintEditSub, string> = { point: '点属性', edge: '线属性', face: '面属性', bone: '骨属性' };

export function EditPointDock(props: EditPointDockProps) {
  const { found, part, point, point2 = null, points, editSub, edges = [], faces = [], addMode } = props;
  const target = part === null || found.proto.engine !== 'fig' ? undefined : found.proto.parts.find((item) => item.id === part);
  const shape: Shape | undefined = target?.paint.type === 'shape' ? target.paint : undefined;
  const count = shape?.points?.length ?? 0;
  const faceTotal = shape?.faces?.length ?? 0;
  const add = (mode: PaintAddMode): void => props.onAddMode(addMode === mode ? null : mode);
  // 已选 / 总数（draw 的「已选 n / m」）：多选时不给这条就成了盲选。
  const edgeTotal = shape === undefined ? 0 : shapeEdges(shape).length;
  const pickedPoints = [...new Set(points ?? [point, point2].filter((item): item is number => item !== null))];
  const picked = editSub === 'point' ? pickedPoints.length
    : editSub === 'edge' ? edges.length
      : faces.length;
  const total = editSub === 'point' ? count : editSub === 'edge' ? edgeTotal : faceTotal;
  const unit = editSub === 'point' ? '点' : editSub === 'edge' ? '边' : '面';
  const scope = `${found.path}:${part ?? ''}`;
  return (
    <DockFrame id={`edit-${editSub}`} title={TITLE[editSub]}>
      {target === undefined ? (
        <p className="note">先在对象态选一块部件，再切「编辑」。</p>
      ) : count === 0 ? (
        <p className="note">这块没有最终点集（紧凑矩形或 path）：先展开成 points 才能编辑。</p>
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
                shape={shape}
                edges={edges}
                addMode={addMode}
                add={add}
                onSubdivide={props.onSubdivide}
                onFilletEdges={props.onFilletEdges}
                onFilletEnd={props.onFilletEnd}
                scope={scope}
                sessions={props.filletSessions}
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
          <p className="note">
            {editHintOf(editSub, addMode)}
          </p>
        </>
      )}
    </DockFrame>
  );
}

