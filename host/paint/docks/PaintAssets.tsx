// 素材面板：一份素材一张骨——点一行就换台面（另一份素材是另一套骨）。
//
// 只有三件事：新建素材 / 复制 / 删除。工程不在这栏（新建工程与打开工程都在竖条上，
// 整个 app 不列工程清单——工程只以文件夹形式出现）；图层在竖条「图层」页。
import type { AssetsProps } from './paint-side-model.ts';

export function PaintAssets({
  state,
  kind,
  onPick,
  onNewProto,
  onProtoDup,
  onProtoRename,
  onProtoDelete,
}: Pick<AssetsProps, 'state' | 'kind' | 'onPick' | 'onNewProto' | 'onProtoDup' | 'onProtoRename' | 'onProtoDelete'>) {
  const scene = state.scene;
  const count = scene?.prototypes.length ?? 0;
  return (
    <>
      <h2>素材</h2>
      {/* 清单照 draw 的 `.item`：类型点 + 名字 + 行尾 tag，选中整块 `#2c3a52`。
          双击一行 = 重命名（能力不丢，不占按钮）。 */}
      <div className="list" data-testid="paint-assets-list">
        {(scene?.prototypes ?? []).map((proto) => (
          <div
            key={proto.kind}
            className={proto.kind === kind ? 'item on' : 'item'}
            data-testid={`asset-${proto.kind}`}
            role="button"
            tabIndex={0}
            onClick={() => onPick(proto.kind)}
            onDoubleClick={() => onProtoRename(proto.kind)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') onPick(proto.kind);
            }}
            title={`${proto.kind} · ${proto.engine === 'fig' ? `${proto.parts.length} 部件` : proto.engine}（双击重命名）`}
          >
            <span className="dot" style={{ background: proto.engine === 'fig' ? '#5b7fae' : '#8f7fc0' }} />
            {proto.kind}
            <span className="tag">{proto.engine === 'fig' ? `${proto.parts.length}p` : proto.engine}</span>
          </div>
        ))}
        {(scene?.prototypes.length ?? 0) === 0 ? <p className="note">这个工程还没有素材</p> : null}
      </div>
      {/* 三件事：新建一份、复制一份、删一份（draw 的 .btns） */}
      <div className="btns">
        <button type="button" data-testid="paint-add-proto" title="新建素材：空白原型（0 骨 0 部件）" onClick={onNewProto}>
          新建
        </button>
        <button type="button" data-testid="paint-proto-dup" disabled={kind === null} title="复制当前素材（目录一起复制，选中副本）" onClick={() => onProtoDup(kind)}>
          复制
        </button>
        <button type="button" data-testid="paint-proto-delete" disabled={kind === null || count <= 1} title={count <= 1 ? '至少留一份素材' : '删除当前素材（目录一起删除）'} onClick={() => onProtoDelete(kind)}>
          删除
        </button>
      </div>
    </>
  );
}
