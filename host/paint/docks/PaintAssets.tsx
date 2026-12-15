// 素材面板：一份素材一张骨——点一行就换台面（另一份素材是另一套骨）。
//
// P2 从 `PaintSide.tsx` 切出：侧栏只剩"两路分派"，这里只画「选择素材 + 所属工程」。
// draw 的对应视图是 `viewProjects`；工程动作（新建 / 打开）与素材动作（复制 / 重命名 / 删除）
// 都归这一页，因为它们都回答"我现在在哪份素材、哪个工程里"。
import type { AssetsProps } from './paint-side-model.ts';

export function PaintAssets({
  state,
  kind,
  onPick,
  onNewProto,
  onNewProject,
  onOpenProject,
  onProtoDup,
  onProtoRename,
  onProtoDelete,
}: AssetsProps) {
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
            <button type="button" className="btn" data-testid={`asset-${proto.kind}`} data-on={proto.kind === kind ? '1' : undefined} onClick={() => onPick(proto.kind)}>
              {proto.kind}
              <span className="badge">{proto.engine === 'fig' ? `${proto.parts.length} 部件` : proto.engine}</span>
            </button>
          </li>
        ))}
        {(scene?.prototypes.length ?? 0) === 0 ? <li className="muted">这个工程还没有素材</li> : null}
      </ul>
      <div className="btns">
        <button type="button" className="btn" data-testid="paint-proto-dup" title="复制这份素材（目录一起复制，选中副本）" disabled={kind === null} onClick={() => onProtoDup(kind)}>
          复制
        </button>
        <button type="button" className="btn" data-testid="paint-proto-rename" title="重命名这份素材（目录与登记表同名）" disabled={kind === null} onClick={() => onProtoRename(kind)}>
          重命名…
        </button>
        <button type="button" className="btn btn--danger" data-testid="paint-proto-delete" title={count <= 1 ? '至少留一份素材' : '删除这份素材（目录一起删除）'} disabled={kind === null || count <= 1} onClick={() => onProtoDelete(kind)}>
          删除
        </button>
      </div>
      <h2>所属工程</h2>
      <p className="muted" data-testid="paint-project">
        {state.root ?? '—'}
      </p>
      <div className="btns">
        <button type="button" className="btn" data-testid="paint-new" title="新建工程：开一个空工程（再自己建素材）" onClick={onNewProject}>
          新建工程
        </button>
        <button type="button" className="btn" data-testid="paint-open" title="打开另一个工程（目录选择）" onClick={onOpenProject}>
          打开…
        </button>
      </div>
    </>
  );
}
