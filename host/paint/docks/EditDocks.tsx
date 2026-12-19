// 编辑态的两块坞：点/边/面坞（`EditPointDock`）与「手绘」续画坞。P2 从 `PaintDocks` 切出。
//
// 两块**可以同时出现**：几何实例进编辑时点边面坞在，选了部件且画笔可用时手绘坞也在——
// 所以这里不能"二选一"地提前 return。手绘实例（`type:'paint'`）反过来：没有点 / 线 / 面，
// 只留手绘坞，且提示语要说清"继续画是追加到这一件"。
import { DockFrame } from '../../components/dock/DockFrame.tsx';
import { EditPointDock } from './EditPointDock.tsx';
import { BrushPanel } from './CreateDock.tsx';
import { hasPartBrushEdit, hasPartGeometry } from '../canvas/paint-scene.ts';
import type { PaintDocksProps } from './paint-docks-model.ts';

export function EditDocks(props: PaintDocksProps) {
  const { found, part, brush, editSub = 'point', addMode = null } = props;
  if (found === null) return null;
  const geometry = hasPartGeometry(found, part);
  const brushEdit = hasPartBrushEdit(found, part);
  return (
    <>
      {editSub !== 'bone' && geometry ? (
        <EditPointDock
          found={found}
          part={part}
          point={props.point ?? null}
          point2={props.point2 ?? null}
          points={props.points ?? []}
          editSub={editSub}
          edges={props.edges ?? []}
          faces={props.faces ?? []}
          addMode={addMode}
          onAddMode={props.onAddMode ?? (() => undefined)}
          onConnect={props.onConnect}
          onDeletePoints={props.onDeletePoints === undefined || part === null ? undefined : (indices) => props.onDeletePoints?.(part, indices)}
          onHoleCut={props.onHoleCut}
          onSubdivide={props.onSubdivide}
          onSubdivideLive={props.onSubdivideLive}
          onSubdivideEnd={props.onSubdivideEnd}
          onSubdivideCancel={props.onSubdivideCancel}
          onFillEdges={props.onFillEdges}
          onDissolveEdges={props.onDissolveEdges}
          onDeleteEdge={props.onDeleteEdge}
          onEdgePointsDelete={props.onEdgePointsDelete}
          onFilletEdges={props.onFilletEdges}
          onFilletFaces={props.onFilletFaces}
          onFilletEnd={props.onFilletEnd}
          onFilletCancel={props.onFilletCancel}
          onEdgesChange={props.onEdgesChange}
          filletSessions={props.filletSessions}
          onDeleteFace={props.onDeleteFace}
          onDeleteFaceClean={props.onDeleteFaceClean}
          onMeltFace={props.onMeltFace}
          onDissolveFace={props.onDissolveFace}
          onSplitFace={props.onSplitFace}
          texture={props.partTexture}
          refReady={props.refReady}
          onExtractTexture={part === null ? undefined : () => props.onExtractTexture?.(part)}
          onClearTexture={part === null ? undefined : () => props.onClearTexture?.(part)}
          onTriangulateLive={props.onTriangulateLive}
          onTriangulateEnd={props.onTriangulateEnd}
          onTriangulateCancel={props.onTriangulateCancel}
          field={props.field}
        />
      ) : null}
      {part !== null && brush !== undefined && brushEdit ? (
        <DockFrame id="brush" title="手绘">
          <BrushPanel brush={brush} onFinish={props.onBrushFinish ?? (() => undefined)} />
          <p className="note">
            {geometry ? '几何实例：继续画会作为笔迹挂在它上面。' : '手绘实例：继续画会追加到这一件（点 / 线 / 面不适用）。'}
          </p>
        </DockFrame>
      ) : null}
    </>
  );
}
