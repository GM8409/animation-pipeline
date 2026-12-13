// B8k · 编辑态（点 / 边 / 面）的右坞：报"这块有几个点、选了哪个"，并切子态 / 加点方式。
//
// 拖点在画布上；点坞不承担画布命中，也不写盘。边 / 面同样在画布上点选；
// 加点方式照 draw 的 dock：点态「面内加点」，边态「增加中点 / 自由加点」。
//
// P2：类型与三段纯文字 → `edit-point-dock-model.ts`；三排按钮 + 引力场 → `EditPointActions.tsx`；
// 圆角 / 细分各自成文件。这里只剩"取几何 → 判能编辑吗 → 挑一排按钮"。
import { shapeEdges } from '../../../runtime/interpreters/fig-topo.ts';
import { DockFrame } from '../../components/dock/DockFrame.tsx';
import { EdgeActions, FaceActions, FieldBlock, PointActions } from './EditPointActions.tsx';
import { editHintOf, editSummaryOf } from './edit-point-dock-model.ts';
import type { EditPointDockProps, Shape } from './edit-point-dock-model.ts';
import type { PaintAddMode, PaintEditSub } from '../canvas/paint-points.ts';

export type { PaintSubdivide, Shape } from './edit-point-dock-model.ts';

const TITLE: Record<PaintEditSub, string> = { point: '点属性', edge: '线属性', face: '面属性', bone: '骨属性' };

export function EditPointDock(props: EditPointDockProps) {
  const { found, part, point, point2 = null, editSub, edges = [], faces = [], addMode, field = null } = props;
  const target = part === null || found.proto.engine !== 'fig' ? undefined : found.proto.parts.find((item) => item.id === part);
  const shape: Shape | undefined = target?.paint.type === 'shape' ? target.paint : undefined;
  const count = shape?.points?.length ?? 0;
  const faceTotal = shape?.faces?.length ?? 0;
  const turned = target !== undefined && (target.rot ?? 0) !== 0;
  const add = (mode: PaintAddMode): void => props.onAddMode(addMode === mode ? null : mode);
  // 已选 / 总数（draw 的「已选 n / m」）：多选时不给这条就成了盲选。
  const edgeTotal = shape === undefined ? 0 : shapeEdges(shape).length;
  const picked = editSub === 'point' ? (point === null ? 0 : 1) + (point2 === null ? 0 : 1)
    : editSub === 'edge' ? edges.length
      : faces.length;
  const total = editSub === 'point' ? count : editSub === 'edge' ? edgeTotal : faceTotal;
  const unit = editSub === 'point' ? '点' : editSub === 'edge' ? '边' : '面';
  return (
    <DockFrame id={`edit-${editSub}`} title={TITLE[editSub]}>
      {target === undefined ? (
        <p className="muted">先在对象态选一块部件，再切「编辑」。</p>
      ) : turned ? (
        <p className="muted">这块带自转：点一动盒中心就动，先归零自转再拖点。</p>
      ) : count === 0 ? (
        <p className="muted">这块没有最终点集（紧凑矩形或 path）：先展开成 points 才能编辑。</p>
      ) : (
        <>
          <p className="muted" data-testid="edit-selected-count" style={{ margin: '0 0 2px' }}>
            已选 {picked} / {total} {unit}
          </p>
          <p className="muted" style={{ margin: '0 0 6px' }}>
            {editSummaryOf({ name: target.name ?? target.id, count, faceTotal, editSub, point, point2, edges, faces })}
          </p>
          {editSub === 'point' && field !== null ? <FieldBlock field={field} /> : null}
          <div className="row" style={{ marginBottom: 6, flexWrap: 'wrap', rowGap: 4 }}>
            {editSub === 'point' ? (
              <PointActions point={point} point2={point2} addMode={addMode} add={add} onConnect={props.onConnect} />
            ) : editSub === 'edge' ? (
              <EdgeActions
                shape={shape}
                edges={edges}
                addMode={addMode}
                add={add}
                onSubdivide={props.onSubdivide}
                onFilletEdges={props.onFilletEdges}
                onFilletEnd={props.onFilletEnd}
                onHoleCut={props.onHoleCut}
                onDissolveEdges={props.onDissolveEdges}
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
              />
            )}
          </div>
          <p className="muted" style={{ margin: 0 }}>
            {editHintOf(editSub, addMode)}
          </p>
        </>
      )}
    </DockFrame>
  );
}
