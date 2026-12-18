// 边细分（M1-01）子面板：进入时已按默认段数（4）完成第一次细分；之后改细分数实时重刷，
// 底部「应用」结束本轮实时会话（结果保留），「取消」还原到点「细分边」之前并回到线属性坞。
import { useState } from 'react';

export function EdgeSubdivide({ onChange, onApply, onCancel }: {
  readonly onChange?: (n: number) => void;
  readonly onApply?: () => void;
  readonly onCancel?: () => void;
}) {
  const [n, setN] = useState(4);
  return (
    <>
      {/* draw 的写法：数字进 `.row`（`.row span` 是 52px 定宽标签，`.row input[type=number]` 有深底样式），
          动作进 `.btns`。散着摆的话两样都拿不到皮肤。 */}
      <label className="row">
        <span>细分数</span>
        <input
          type="number"
          data-testid="paint-sub-n"
          aria-label="细分段数"
          min={2}
          max={32}
          step={1}
          value={n}
          onChange={(event) => {
            const next = Math.round(Number(event.target.value));
            if (!Number.isFinite(next)) return;
            const clamped = Math.min(32, Math.max(2, next));
            setN(clamped);
            onChange?.(clamped);
          }}
        />
      </label>
      <div className="btns">
        <button type="button" data-testid="paint-subdivide" title="保留本次细分结果并回到线属性面板" onClick={() => onApply?.()}>
          应用
        </button>
        <button type="button" data-testid="paint-sub-cancel" title="取消本次细分，还原到点「细分边」之前" onClick={() => onCancel?.()}>
          取消
        </button>
      </div>
    </>
  );
}