// 骨绑定 / 选中列表共用的横排胶囊标签（选中列表图4口径：类型 + 名字 + ×/＋）。
// 与 `PaintSelectionDock` 的 `SelectionList` 共用 `.selection-chip*` 皮肤；行内点击动作由调用方决定。
export function BindChip({
  kind,
  name,
  nameTestId,
  glyph = '✕',
  title,
  testId,
  rowTestId,
  dataBone,
  dataBinds,
  action,
  onClick,
}: {
  /** 中文类型短标：骨 / 实例。 */
  readonly kind: string;
  readonly name: string;
  readonly nameTestId?: string;
  readonly glyph?: string;
  readonly title?: string;
  readonly testId?: string;
  /** 原 `.skbound-row` 上的行 testid（如 `part-part1` / `part-bind-bone4`），用 display: contents 包装保留。 */
  readonly rowTestId?: string;
  readonly dataBone?: string;
  readonly dataBinds?: string;
  readonly action?: 'unbind' | 'bind';
  readonly onClick?: () => void;
}) {
  const body = (
    <>
      <span className="selection-chip-kind">{kind}</span>
      <span className="selection-chip-name" data-testid={nameTestId}>{name}</span>
      <span className="selection-chip-x" aria-hidden="true">{glyph}</span>
    </>
  );
  const chip = onClick === undefined ? (
    <span className="selection-chip" data-kind={kind === '骨' ? 'bone' : 'part'} title={title}>{body}</span>
  ) : (
    <button
      type="button"
      className="selection-chip"
      data-kind={kind === '骨' ? 'bone' : 'part'}
      data-action={action}
      data-testid={testId}
      data-unbind-bone={action === 'unbind' ? dataBone : undefined}
      title={title}
      onClick={onClick}
    >
      {body}
    </button>
  );
  if (rowTestId === undefined) return chip;
  return (
    <span
      className="bind-chip"
      data-testid={rowTestId}
      data-bone={dataBone ?? ''}
      data-binds={dataBinds ?? ''}
    >
      {chip}
    </span>
  );
}