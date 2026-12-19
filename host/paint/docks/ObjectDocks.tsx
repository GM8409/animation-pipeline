// 对象态的两块坞：多选坞（外部组装）/「实例属性」/「创建几何」。P2 从 `PaintDocks` 切出。
//
// 「实例属性」里那三行是同一件事的三种情况：空白素材没东西可改、没选部件给提示、选了就出 `PartBox`。
import { DockFrame } from '../../components/dock/DockFrame.tsx';
import { PartBox } from '../canvas/PartBox.tsx';
import { partSummaryOf, partSwatchOf } from '../ops/part-view.ts';
import { CreateDock, BrushPanel } from './CreateDock.tsx';
import { ObjectBoneDock } from './ObjectBoneDock.tsx';
import type { PaintDocksProps } from './paint-docks-model.ts';

export function ObjectDocks(props: PaintDocksProps) {
  const { found, part, policy, createTool, createOpts, brush, onBrushFinish } = props;
  if (found === null) return null;
  const actions = policy.actions;
  const d = {
    onPickPart: props.onPickPart,
    onBox: props.onBox,
  };
  // 对象态单选一根骨（没选部件、非骨架态）：shape 坞切成「骨属性」（draw syncInspector 的 oneBone）。
  const soloBone =
    part === null
    && props.skeleton !== true
    && found.proto.engine === 'fig'
    && props.selBones?.length === 1
      ? props.selBones[0]
      : undefined;
  return (
    <>
      {props.hasPending === true || props.selectionDock != null ? null : soloBone !== undefined ? (
        <DockFrame id="shape" title="骨属性">
          <ObjectBoneDock
            proto={found.proto}
            path={found.path}
            bone={soloBone}
            onBone={props.onBone}
            bindPickMode={props.bindPickMode}
            onBindToggle={props.onBindToggle}
            onRelBind={props.onRelBind}
            onDeleteSelection={props.onDeleteSelection ?? (() => Promise.resolve(false))}
          />
        </DockFrame>
      ) : (
        <DockFrame id="shape" title="实例属性">
          {/* 部件清单照 draw 的 `.srow`（一行一块，选中变蓝）：以前是 `.paint-list > button`，
              一个部件也画成一枚白底胶囊，看着像"按钮"而不是"这一块" */}
          {/* 没选实例时列清单方便挑；选中后只留「名称」及以下属性，避免实例多时把整张坞撑长。 */}
          {part === null && found.proto.engine === 'fig' && found.proto.parts.length > 0 ? (
            <div data-testid="paint-part-list">
              {found.proto.parts.map((item) => (
                <div key={item.id} className="srow" data-testid={`dock-part-${item.id}`} role="button" tabIndex={0} onClick={() => d.onPickPart(item.id)} onKeyDown={(event) => { if (event.key === 'Enter') d.onPickPart(item.id); }}>
                  <span className="sind" />
                  <span className="sw" style={{ background: partSwatchOf(item.paint) }} />
                  <span className="nm">{item.name ?? item.id}</span>
                  <span className="sty">{partSummaryOf(item.paint)}</span>
                </div>
              ))}
            </div>
          ) : null}
          {found.proto.engine === 'fig' && found.proto.parts.length === 0 ? (
            <p className="note">
              空白素材：没有部件可改。加骨在骨架姿态「进入骨架编辑」；加部件属绘画工具组，未做。
            </p>
          ) : part === null ? (
            <p className="note">
              点画布上的一块部件（或上面一行）：改它的盒（点集会跟着缩放）。
            </p>
          ) : (
            <PartBox
              found={found}
              part={part}
              onBox={d.onBox}
              onBoxPreview={props.onBoxPreview}
              onBoxCommit={props.onBoxCommit}
              onRadius={props.onRadius}
              onRadiusPreview={props.onRadiusPreview}
              onRadiusCommit={props.onRadiusCommit}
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
        refReady={props.refReady === true}
      />
      {brush === undefined ? null : (
        <DockFrame id="brush" title="手绘">
          <BrushPanel brush={brush} onFinish={onBrushFinish ?? (() => undefined)} />
          <p className="note">对象态画完会新建一个手绘实例；进编辑态选中手绘 / 几何实例后继续画，笔迹会追加到它。切到「选择」会自动保存本批笔迹。</p>
        </DockFrame>
      )}
    </>
  );
}
