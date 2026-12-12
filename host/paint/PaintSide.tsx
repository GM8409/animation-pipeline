// B8e · 绘画台的侧栏：素材列表 / 这份素材的图层（部件与骨）
//
// draw 的 `viewProjects`（选择素材）与 `viewLayers`（图层管理器）在这里。差别只有一处：
// draw 的图层是"形状 + 点 + 边 + 面"，我们现在的素材只有部件与非骨绘制，所以这一栏
// 列的是**这份素材的部件**和**它的骨树**——不列实例（实例属于剪辑页）。
import type { SceneState } from '../app/state.ts';
import type { BoneNode } from '../../runtime/bones.ts';
import { partBindsOf } from '../../runtime/bones.ts';
import { findProto } from '../app/lookup.ts';
import type { PaintView } from './PaintChrome.tsx';

export function PaintSide({
  state,
  kind,
  view,
  bone,
  tree,
  onPick,
  onBone,
}: {
  readonly state: SceneState;
  readonly kind: string | null;
  readonly view: PaintView;
  readonly bone: string | null;
  readonly tree: readonly BoneNode[];
  readonly onPick: (kind: string) => void;
  readonly onBone: (bone: string) => void;
}) {
  return (
    <section className="side" data-testid="paint-side" data-view={view}>
      {view === 'assets' ? (
        <Assets state={state} kind={kind} onPick={onPick} />
      ) : (
        <Layers state={state} kind={kind} bone={bone} tree={tree} onBone={onBone} />
      )}
    </section>
  );
}

/** 素材列表：一份素材一张骨——点一行就换台面（另一份素材是另一套骨）。 */
function Assets({
  state,
  kind,
  onPick,
}: {
  readonly state: SceneState;
  readonly kind: string | null;
  readonly onPick: (kind: string) => void;
}) {
  const scene = state.scene;
  return (
    <>
      <h2>素材</h2>
      <ul className="paint-list" data-testid="paint-assets-list">
        {(scene?.prototypes ?? []).map((proto) => (
          <li key={proto.kind}>
            <button type="button" data-testid={`asset-${proto.kind}`} data-on={proto.kind === kind ? '1' : '0'} onClick={() => onPick(proto.kind)}>
              {proto.kind}
              <span className="badge">{proto.engine === 'fig' ? `${proto.parts.length} 部件` : proto.engine}</span>            </button>
          </li>
        ))}
        {(scene?.prototypes.length ?? 0) === 0 ? <li className="muted">这个工程还没有素材</li> : null}
      </ul>
      <h2>工程</h2>
      <p className="muted" style={{ margin: 0 }} data-testid="paint-project">
        {scene?.project.title ?? '—'}
      </p>
      <p className="muted" style={{ margin: 0 }}>
        {state.root}
      </p>
    </>
  );
}

/**
 * 图层管理器：这份素材的部件（各自绑在哪根骨上）与骨树。
 *
 * 骨树与部件分开列：draw 里"形状"和"骨"从来不是一张表——部件是画出来的东西，
 * 骨是驱动它的东西；把它们混在一起，读起来就像"部件属于骨"，正是绑定语义最容易错的地方。
 */
function Layers({
  state,
  kind,
  bone,
  tree,
  onBone,
}: {
  readonly state: SceneState;
  readonly kind: string | null;
  readonly bone: string | null;
  readonly tree: readonly BoneNode[];
  readonly onBone: (bone: string) => void;
}) {
  const found = state.scene === null || kind === null ? null : findProto(state.scene, kind);
  const parts = found === null ? [] : partBindsOf(found.proto);
  return (
    <>
      <h2>图层（{kind ?? '未选素材'}）</h2>
      <ul className="paint-list" data-testid="paint-parts">
        {parts.map((part) => (
          <li key={part.id} className="row" data-testid={`paint-part-${part.id}`} data-bone={part.bone ?? ''}>
            <span>{part.id}</span>
            <span className="muted">{part.bone ?? '未绑骨'}</span>
          </li>
        ))}
        {parts.length === 0 ? <li className="muted">这份素材没有可列的部件</li> : null}
      </ul>
      <h2>骨架</h2>
      <ul className="paint-list" data-testid="paint-bones">
        {tree.map((node) => (
          <li key={node.id}>
            <button
              type="button"
              data-testid={`paint-bone-${node.id}`}
              data-on={node.id === bone ? '1' : '0'}
              style={{ paddingLeft: 6 + node.depth * 12 }}
              title={`${node.id}｜长 ${Math.round(node.len)}｜静息角 ${Math.round(node.ang)}°`}
              onClick={() => onBone(node.id)}
            >
              {node.name === null ? node.id : `${node.name}（${node.id}）`}
              <span className="badge">{Math.round(node.len)}</span>
            </button>
          </li>
        ))}
        {tree.length === 0 ? <li className="muted">这份素材还没有骨</li> : null}
      </ul>
    </>
  );
}
