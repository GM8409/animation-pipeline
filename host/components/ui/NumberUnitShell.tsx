// 数值输入 + 单位的外壳（NumberField / LiveNumberField 共用）：
// width:auto 是必须的——draw 的 `.row span`（part-lab.css 87）把行内每个 span 定死 52px，
// 不显式覆盖的话数值框会被压成小方块，单位也会被撑成 52px。
import type { CSSProperties, ReactNode } from 'react';

/** 数值输入在 flex 外壳里占满剩余宽度。 */
export const NUMBER_INPUT_STYLE: CSSProperties = { width: '100%', minWidth: 0 };

export function NumberUnitShell({ unit, children }: {
  readonly unit?: string;
  readonly children: ReactNode;
}) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, flex: '1 1 0', minWidth: 0, width: 'auto' }}>
      {children}
      {unit === undefined ? null : (
        <span style={{ width: 'auto', flex: 'none', fontSize: 9.5, color: '#6d7887' }}>{unit}</span>
      )}
    </span>
  );
}