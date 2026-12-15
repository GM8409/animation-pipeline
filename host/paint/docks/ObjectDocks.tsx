// 对象态的两块坞：多选坞（外部组装）/「实例属性」/「创建几何」。P2 从 `PaintDocks` 切出。
//
// 「实例属性」里那三行是同一件事的三种情况：空白素材没东西可改、没选部件给提示、选了就出 `PartBox`。
import { DockFrame } from '../../components/dock/DockFrame.tsx';
import { PartBox } from '../canvas/PartBox.tsx';
import { CreateDock } from './CreateDock.tsx';
import type { PaintDocksProps } from './paint-docks-model.ts';

export function ObjectDocks(props: PaintDocksProps) {
  const { found, part, policy, createTool, createOpts, brush, onBrushFinish } = props;
  if (found === null) return null;
  const actions = policy.actions;
  const d = {
    onPickPart: props.onPickPart,
    onBox: props.onBox,
  };
  return (
    <>
      {props.hasPending === true || props.selectionDock != null ? null : (
        <DockFrame id="shape" title="实例属性">
          <ul className="paint-list" data-testid="paint-part-list">
            {found.proto.engine === 'fig'
              ? found.proto.parts.map((item) => (
                  <li key={item.id}>
                    <button type="button" data-testid={`dock-part-${item.id}`} data-on={item.id === part ? '1' : '0'} onClick={() => d.onPickPart(item.id)}>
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
            <PartBox
              found={found}
              part={part}
              onBox={d.onBox}
              onRadius={props.onRadius}
              onStyle={props.onStyle}
              onStylePreview={props.onStylePreview}
              onStyleCommit={props.onStyleCommit}
              onAlpha={props.onAlpha}
              onAlphaEnd={props.onAlphaEnd}
              onRename={props.onRename ?? (() => undefined)}
              onDelete={props.onDeletePart ?? (() => undefined)}
              onUnbind={props.onUnbind}
              deleteAction={actions.deleteSelection}
              facePick={props.facePick}
              onSplitFacePick={props.onSplitFacePick}
            />
          )}
        </DockFrame>
      )}
      <CreateDock
        createTool={createTool ?? null}
        createOpts={createOpts}
        onTool={props.onTool ?? (() => undefined)}
        onOpt={props.onCreateOpt}
        hasPending={props.hasPending ?? false}
        bonePending={props.bonePending ?? false}
        pendingName={props.pendingName ?? null}
        onFinish={props.onFinishCreate}
        onCancel={props.onCancelCreate}
        shapeAction={actions.createShape}
        boneAction={actions.createBoneChain}
        brush={brush}
        onBrushFinish={onBrushFinish}
      />
    </>
  );
}
