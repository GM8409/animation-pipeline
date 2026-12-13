// B8e / B8f · 绘画台的侧栏：选择素材 / 图层管理器（这份素材的部件）
//
// draw 的 `viewProjects`（选择素材）与 `viewLayers`（图层管理器）在这里。
// B8f 起**骨树搬到右侧坞**（draw 的 `dock-rigtree`）：侧栏是"列东西"，坞是"改东西"，
// 把可点的骨树塞在侧栏里，会让人分不清"选中"与"改结构"发生在哪一层。
import type { SceneState } from '../../app/state.ts';
import { findProto } from '../../app/lookup.ts';
import type { PaintView } from '../PaintChrome.tsx';
import { PaintLayers } from './PaintLayers.tsx';
import type { LayerEdit } from '../../../runtime/interpreters/layers.ts';

export function PaintSide({
  state,
  kind,
  view,
  part,
  layer,
  onPick,
  onPickPart,
  onPickLayer,
  onLayerAdd,
  onLayerDup,
  onLayerDelete,
  onLayerEdit,
  onLayerPreview,
  onLayerCommit,
  onFocusLayer,
  mode,
  pull,
  onPull,
  onNewProto,
  onNewProject,
  onOpenProject,
  onProtoDup,
  onProtoRename,
  onProtoDelete,
}: {
  readonly state: SceneState;
  readonly kind: string | null;
  readonly view: PaintView;
  readonly part: string | null;
  readonly layer: string | null;
  readonly onPick: (kind: string) => void;
  readonly onPickPart: (part: string) => void;
  readonly onPickLayer: (layer: string) => void;
  readonly onLayerAdd: () => void;
  readonly onLayerDup: (layer: string) => void;
  readonly onLayerDelete: (layer: string) => void;
  readonly onLayerEdit: (edit: LayerEdit) => void;
  /** M3-03 整层不透明度：实时改动 + 松手收会话。 */
  readonly onLayerPreview: (edit: LayerEdit & { readonly k: 'layerOpacity' }) => void;
  readonly onLayerCommit: (edit: LayerEdit & { readonly k: 'layerOpacity' }) => void;
  /** M3-04 迁入实例：`pull` 是要迁进的那一层（拾取态），`mode` 用来判对象态。 */
  readonly mode: string;
  readonly pull: string | null;
  readonly onPull: (layer: string) => void;
  /** M3-01 视角锚定：把画布 fit 到这一层的包围盒。 */
  readonly onFocusLayer: (layer: string) => void;
  /** 素材面板里的"＋"：与竖条同一个动作（一处是"我在看素材"，一处是"我要加一份"）。 */
  readonly onNewProto: () => void;
  /** 工程动作归「选择素材」视图（draw 的工程视图有 新建 / 打开）。 */
  readonly onNewProject: () => void;
  readonly onOpenProject: () => void;
  /** M4-01～03：draw 对「工程」的复制 / 重命名 / 删除，在本工程是**素材**。 */
  readonly onProtoDup: (kind: string | null) => void;
  readonly onProtoRename: (kind: string | null) => void;
  readonly onProtoDelete: (kind: string | null) => void;
}) {
  return (
    <section className="side" data-testid="paint-side" data-view={view}>
      {view === 'assets' ? (
        <Assets state={state} kind={kind} onPick={onPick} onNewProto={onNewProto} onNewProject={onNewProject} onOpenProject={onOpenProject} onProtoDup={onProtoDup} onProtoRename={onProtoRename} onProtoDelete={onProtoDelete} />
      ) : (
        <PaintLayers
          state={state}
          kind={kind}
          part={part}
          layer={layer}
          onPickPart={onPickPart}
          onPickLayer={onPickLayer}
          onLayerAdd={onLayerAdd}
          onLayerDup={onLayerDup}
          onLayerDelete={onLayerDelete}
          onLayerEdit={onLayerEdit}
          onLayerPreview={onLayerPreview}
          onLayerCommit={onLayerCommit}
          mode={mode}
          pull={pull}
          onPull={onPull}
          onFocusLayer={onFocusLayer}
        />
      )}
    </section>
  );
}

/** 素材列表：一份素材一张骨——点一行就换台面（另一份素材是另一套骨）。 */
function Assets({
  state,
  kind,
  onPick,
  onNewProto,
  onNewProject,
  onOpenProject,
  onProtoDup,
  onProtoRename,
  onProtoDelete,
}: {
  readonly state: SceneState;
  readonly kind: string | null;
  readonly onPick: (kind: string) => void;
  readonly onNewProto: () => void;
  readonly onNewProject: () => void;
  readonly onOpenProject: () => void;
  readonly onProtoDup: (kind: string | null) => void;
  readonly onProtoRename: (kind: string | null) => void;
  readonly onProtoDelete: (kind: string | null) => void;
}) {
  const scene = state.scene;
  const count = scene?.prototypes.length ?? 0;
  return (
    <>
      <h2 className="side-head">
        选择素材
        <button type="button" className="side-add" data-testid="paint-add-proto" title="新建素材：空白原型（0 骨 0 部件）" onClick={onNewProto}>
          ＋
        </button>
      </h2>
      <ul className="paint-list" data-testid="paint-assets-list">
        {(scene?.prototypes ?? []).map((proto) => (
          <li key={proto.kind}>
            <button type="button" data-testid={`asset-${proto.kind}`} data-on={proto.kind === kind ? '1' : '0'} onClick={() => onPick(proto.kind)}>
              {proto.kind}
              <span className="badge">{proto.engine === 'fig' ? `${proto.parts.length} 部件` : proto.engine}</span>
            </button>
          </li>
        ))}
        {(scene?.prototypes.length ?? 0) === 0 ? <li className="muted">这个工程还没有素材</li> : null}
      </ul>
      <div className="row" style={{ marginTop: 6 }}>
        <button type="button" data-testid="paint-proto-dup" title="复制这份素材（目录一起复制，选中副本）" disabled={kind === null} onClick={() => onProtoDup(kind)}>
          复制
        </button>
        <button type="button" data-testid="paint-proto-rename" title="重命名这份素材（目录与登记表同名）" disabled={kind === null} onClick={() => onProtoRename(kind)}>
          重命名…
        </button>
        <button type="button" data-testid="paint-proto-delete" title={count <= 1 ? '至少留一份素材' : '删除这份素材（目录一起删除）'} disabled={kind === null || count <= 1} onClick={() => onProtoDelete(kind)}>
          删除
        </button>
      </div>
      <h2>所属工程</h2>
      <p className="muted" style={{ margin: 0 }} data-testid="paint-project">
        {state.root ?? '—'}
      </p>
      <div className="row" style={{ marginTop: 6 }}>
        <button type="button" data-testid="paint-new" title="新建工程：开一个空工程（再自己建素材）" onClick={onNewProject}>
          新建工程
        </button>
        <button type="button" data-testid="paint-open" title="打开另一个工程（目录选择）" onClick={onOpenProject}>
          打开…
        </button>
      </div>
    </>
  );
}


