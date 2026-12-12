// B8f · 部件绑定（从 `BonePanel.tsx` 抽出来：绘画台要把"骨结构"与"部件绑定"拆成两个坞）
//
// 语义没变（2026-12-12 定）：绑定是**素材**的事实（`part.bone` = draw 的 `shape.binds`），
// 写 `proto.json`、几何一格不动；剪辑侧看不到这一块，它只认 `pose:<骨>`。
//
// 用 `div` 不用 `Field`：`Field` 是 `<label>`，里面装一排按钮时点一下会顺着 label 的激活行为
// 再点一次（jsdom 实测双触发）。
export interface PartRow {
  readonly id: string;
  readonly bone: string | null;
}

export function PartBinds({
  parts,
  bone,
  path,
  onBindPart,
}: {
  readonly parts: readonly PartRow[];
  /** 当前选中的骨：`null` = 没选骨，只列"各自绑在哪"，不给绑/解绑按钮。 */
  readonly bone: string | null;
  readonly path: string | null;
  readonly onBindPart?: (path: string, part: string, bone: string | null) => void;
}) {
  if (parts.length === 0) return <p style={{ color: '#6f6f7a', margin: '2px 0' }}>这份素材没有部件</p>;
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, margin: '2px 0' }}>
      <span style={{ width: 56, flex: 'none', color: '#8a8a96' }}>部件</span>
      <div data-testid="part-binds" style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: 1 }}>
        {parts.map((part) => (
          <div key={part.id} data-testid={`part-${part.id}`} data-bone={part.bone ?? ''} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <span style={{ minWidth: 72 }}>{part.id}</span>
            <span style={{ color: '#6f6f7a', flex: 1 }}>{part.bone ?? '未绑骨'}</span>
            {bone !== null && onBindPart !== undefined && path !== null ? (
              part.bone === bone ? (
                <button
                  type="button"
                  data-testid={`unbind-part-${part.id}`}
                  title={`把 ${part.id} 从 ${bone} 上解绑（几何停在原处，不再跟姿态）`}
                  style={{ background: '#2b1c1c', color: 'inherit', border: '1px solid #4a2a2a', borderRadius: 4, padding: '1px 6px' }}
                  onClick={() => onBindPart(path, part.id, null)}
                >
                  解绑
                </button>
              ) : (
                <button
                  type="button"
                  data-testid={`bind-part-${part.id}`}
                  title={`把 ${part.id} 绑到 ${bone}（几何不动）`}
                  style={{ background: '#1c2620', color: 'inherit', border: '1px solid #2a4a34', borderRadius: 4, padding: '1px 6px' }}
                  onClick={() => onBindPart(path, part.id, bone)}
                >
                  绑到 {bone}
                </button>
              )
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}
