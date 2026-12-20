// 工程 modal 顶部的三段页签：打开 / 新建 / 另存。
// 外观交给 `.pm-tabs`（project-modal.css），这里只管可枚举的三选一与既有 testid。
import { MODES } from './modes.ts';
import type { Mode } from './modes.ts';

export function ModeTabs({ mode, onSwitch }: { readonly mode: Mode; readonly onSwitch: (next: Mode) => void }) {
  return (
    <div className="pm-tabs" role="tablist" aria-label="工程操作">
      {MODES.map((item) => (
        <button
          key={item.id}
          type="button"
          role="tab"
          className={mode === item.id ? 'pm-tab on' : 'pm-tab'}
          data-testid={`mode-${item.id}`}
          aria-selected={mode === item.id}
          data-on={mode === item.id ? '1' : undefined}
          onClick={() => onSwitch(item.id)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}