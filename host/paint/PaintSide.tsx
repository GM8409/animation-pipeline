// B8e / B8f · 绘画台的侧栏：选择素材 / 图层管理器（这份素材的部件）
//
// draw 的 `viewProjects`（选择素材）与 `viewLayers`（图层管理器）在这里。
// B8f 起**骨树搬到右侧坞**（draw 的 `dock-rigtree`）：侧栏是"列东西"，坞是"改东西"，
// 把可点的骨树塞在侧栏里，会让人分不清"选中"与"改结构"发生在哪一层。
import type { SceneState } from '../app/state.ts';
import { partBindsOf } from '../../runtime/bones.ts';
import { layersOf, partsOfLayer } from '../../runtime/interpreters/layers.ts';
import { findProto } from '../app/lookup.ts';
import type { PaintView } from './PaintChrome.tsx';

export function PaintSide({
  state,
  kind,
  view,
  part,
  onPick,
  onPickPart,
  onNewProto,
  onNewProject,
  onOpenProject,
}: {
  readonly state: SceneState;
  readonly kind: string | null;
  readonly view: PaintView;
  readonly part: string | null;
  readonly onPick: (kind: string) => void;
  readonly onPickPart: (part: string) => void;
  /** 素材面板里的"＋"：与竖条同一个动作（一处是"我在看素材"，一处是"我要加一份"）。 */
  readonly onNewProto: () => void;
  /** 工程动作归「选择素材」视图（draw 的工程视图有 新建 / 打开）。 */
  readonly onNewProject: () => void;
  readonly onOpenProject: () => void;
}) {
  return (
    <section className="side" data-testid="paint-side" data-view={view}>
      {view === 'assets' ? (
        <Assets state={state} kind={kind} onPick={onPick} onNewProto={onNewProto} onNewProject={onNewProject} onOpenProject={onOpenProject} />
      ) : (
        <Layers state={state} kind={kind} part={part} onPickPart={onPickPart} />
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
}: {
  readonly state: SceneState;
  readonly kind: string | null;
  readonly onPick: (kind: string) => void;
  readonly onNewProto: () => void;
  readonly onNewProject: () => void;
  readonly onOpenProject: () => void;
}) {
  const scene = state.scene;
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

/**
 * 图层管理器：draw 的 layer → shape 树。
 *
 * 数据里的 `layers` 数组是整层 z（底→顶），`parts` 数组是层内前后；侧栏按 draw 的方式
 * **反着列**（顶层在上、层内顶层在上）。层可以展开 / 收起，但收起状态只是本页 UI，不写盘。
 */
function Layers({ state, kind, part, onPickPart }: { readonly state: SceneState; readonly kind: string | null; readonly part: string | null; readonly onPickPart: (part: string) => void }) {
  const found = state.scene === null || kind === null ? null : findProto(state.scene, kind);
  const proto = found?.proto.engine === 'fig' ? found.proto : null;
  const layers = proto === null ? [] : layersOf(proto);
  const binds = new Map((proto === null ? [] : partBindsOf(proto)).map((item) => [item.id, item.bone] as const));
  return (
    <>
      <h2>图层（{kind ?? '未选素材'}）</h2>
      <ul className="paint-list paint-tree" data-testid="paint-parts">
        {layers.slice().reverse().map((layer) => {
          const members = proto === null ? [] : partsOfLayer(proto, layer.id);
          return (
            <li key={layer.id} data-testid={`paint-layer-${layer.id}`} data-on={members.some((item) => item.id === part) ? '1' : '0'}>
              <details open>
                <summary className="paint-layer-row">
                  <span>{layer.name ?? layer.id}</span>
                  <span className="badge">{members.length}</span>
                </summary>
                <ul className="paint-list">
                  {members.slice().reverse().map((item) => (
                    <li key={item.id} className="row" data-testid={`paint-part-${item.id}`} data-bone={binds.get(item.id) ?? ''} data-on={item.id === part ? '1' : '0'}>
                      <button type="button" className="paint-part-row" onClick={() => onPickPart(item.id)} title="选中这块部件">
                        <span>{item.name ?? item.id}</span>
                        <span className="muted">{binds.get(item.id) ?? '未绑骨'}</span>
                      </button>
                    </li>
                  ))}
                  {members.length === 0 ? <li className="muted">这一层还没有部件</li> : null}
                </ul>
              </details>
            </li>
          );
        })}
        {layers.length === 0 ? <li className="muted">这份素材没有层</li> : null}
      </ul>
    </>
  );
}
