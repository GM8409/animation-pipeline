// 模式页签 + 当前模式的一句提示：四种模式共用一套控件，区别只在"选定之后做什么"。
import { MODES } from './modes.ts';
import type { Mode } from './modes.ts';

export function ModeTabs({ mode, onSwitch }: { readonly mode: Mode; readonly onSwitch: (next: Mode) => void }) {
  return (
    <>
      <nav className="btns mb-8">
        {MODES.map((item) => (
          <button
            key={item.id}
            type="button"
            className="btn"
            data-testid={`mode-${item.id}`}
            aria-pressed={mode === item.id}
            data-on={mode === item.id ? '1' : undefined}
            onClick={() => onSwitch(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>
      <p className="note">{MODES.find((item) => item.id === mode)?.hint}</p>
    </>
  );
}
