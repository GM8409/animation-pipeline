// 选中坞里的选择集列表（组合 / 布尔操作已收进通用 `DockActions`）。
//
// 选择集用并排胶囊标签（flex-wrap）：每个标签 = 类型 + 名字 + ×，点一下取消这一项；
// 不再借用 `.btns` 的等分大按钮，避免多选骨时排成两列大块把面板撑高。
export function SelectionList({ parts, bones, partLabel, boneLabel, onRemovePart, onRemoveBone }: {
  readonly parts: readonly string[];
  readonly bones: readonly string[];
  readonly partLabel: (id: string) => string;
  readonly boneLabel: (id: string) => string;
  readonly onRemovePart: (id: string) => void;
  readonly onRemoveBone: (id: string) => void;
}) {
  if (parts.length + bones.length === 0) return null;
  return (
    <div className="selection-chips" data-testid="paint-selection-list">
      {parts.map((id) => (
        <button
          key={`p-${id}`}
          type="button"
          className="selection-chip"
          data-kind="part"
          data-testid={`paint-selection-remove-${id}`}
          title={`取消选中实例 ${partLabel(id)}`}
          onClick={() => onRemovePart(id)}
        >
          <span className="selection-chip-kind">实例</span>
          <span className="selection-chip-name">{partLabel(id)}</span>
          <span className="selection-chip-x" aria-hidden="true">✕</span>
        </button>
      ))}
      {bones.map((id) => (
        <button
          key={`b-${id}`}
          type="button"
          className="selection-chip"
          data-kind="bone"
          data-testid={`paint-selection-remove-${id}`}
          title={`取消选中骨 ${boneLabel(id)}`}
          onClick={() => onRemoveBone(id)}
        >
          <span className="selection-chip-kind">骨</span>
          <span className="selection-chip-name">{boneLabel(id)}</span>
          <span className="selection-chip-x" aria-hidden="true">✕</span>
        </button>
      ))}
    </div>
  );
}