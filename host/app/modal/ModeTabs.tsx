// 模式页签 + 当前模式的一句提示：四种模式共用一套控件，区别只在"选定之后做什么"。
import { MODES } from './modes.ts';
import type { Mode } from './modes.ts';

export function ModeTabs({ mode, onSwitch }: { readonly mode: Mode; readonly onSwitch: (next: Mode) => void }) {
  return (
    <>
      <nav style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
        {MODES.map((item) => (
          <button
            key={item.id}
            type="button"
            data-testid={`mode-${item.id}`}
            aria-pressed={mode === item.id}
            onClick={() => onSwitch(item.id)}
            style={{ background: mode === item.id ? '#26262f' : 'none', color: 'inherit', border: '1px solid #2c2c36', borderRadius: 4, padding: '2px 8px', cursor: 'pointer' }}
          >
            {item.label}
          </button>
        ))}
      </nav>
      <p style={{ color: '#6f6f7a', margin: '0 0 6px' }}>{MODES.find((item) => item.id === mode)?.hint}</p>
    </>
  );
}
