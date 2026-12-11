// B8d2 · 左侧模式条（从 `AppShell.tsx` 拆出来的：壳本体顶到 409 行，硬线 400）
//
// 三个模式按钮各自发一条 `mode` 命令；最下面是撤销（draw 的 `#undoBtn`）。
import type { Mode } from './session.ts';
import { dispatchSession } from './commands.ts';

/** 三态开关（draw 的 对象 / 编辑 / 骨架；这里只搬"有哪三态"，子工具属 B6d）。 */
const MODES = [
  { id: 'object', label: '对象' },
  { id: 'edit', label: '编辑' },
  { id: 'skeleton', label: '骨架' },
] as const satisfies readonly { readonly id: Mode; readonly label: string }[];

export function ModeRail({
  mode,
  onUndo,
  status,
}: {
  readonly mode: Mode;
  readonly onUndo: () => void;
  /** 撤销的结果（"已撤销 clips/pose.json（34 ms）"）：挂在撤销按钮下面，没选中实例时也看得见。 */
  readonly status?: string;
}) {
  return (
    <nav className="rail" aria-label="模式">
      {MODES.map((entry) => (
        <button
          key={entry.id}
          type="button"
          data-testid={`mode-${entry.id}`}
          data-on={mode === entry.id ? '1' : '0'}
          onClick={() => dispatchSession({ k: 'mode', mode: entry.id })}
        >
          {entry.label}
        </button>
      ))}
      <button
        type="button"
        data-testid="undo"
        title="撤销上一次写盘（文档层才有 .bak）"
        onClick={onUndo}
        style={{ marginTop: 8, borderTop: '1px solid #2c2c36', paddingTop: 6 }}
      >
        撤销
      </button>
      {status === undefined ? null : (
        <p
          data-testid="undo-status"
          title={status}
          style={{ color: status.startsWith('已撤销') ? '#7fb069' : '#d16a6a', fontSize: 10, lineHeight: 1.3, margin: '4px 0 0', overflow: 'hidden', textAlign: 'center' }}
        >
          {/* 竖条只有 40px：整句塞不进去（第一版就是溢出到画布上），这里只给一个记号，全文在 title 里。 */}
          {status.startsWith('已撤销') ? '已撤销 ✓' : '没撤成'}
        </p>
      )}
    </nav>
  );
}
