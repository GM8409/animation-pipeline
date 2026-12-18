// 模式页签 + 当前模式的一句提示：四种模式共用一套控件，区别只在"选定之后做什么"。
//
// 皮肤：四个页签是"四选一"，用 draw 的 `.seg`（app.css 1286）最像；单看剪辑页也仍是
// 一排等宽按钮（controls.css 的 `.btns` + `.btn` 同样命中）。
import { MODES } from './modes.ts';
import type { Mode } from './modes.ts';

export function ModeTabs({ mode, onSwitch }: { readonly mode: Mode; readonly onSwitch: (next: Mode) => void }) {
  return (
    <>
      <div className="seg" role="tablist">
        {MODES.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            className={mode === item.id ? 'btn on' : 'btn'}
            data-testid={`mode-${item.id}`}
            aria-selected={mode === item.id}
            data-on={mode === item.id ? '1' : undefined}
            onClick={() => onSwitch(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <p className="note">{MODES.find((item) => item.id === mode)?.hint}</p>
    </>
  );
}
