// 右键菜单的「步长」段（draw `#popStep`）：只在选了实例时露出；骨没有键盘微调。
// P2 从 `PaintOpsMenu.tsx` 切出。样式走 draw 的 `.pop-sec` / `.pop-row` / `.pop-hint`。
export function OpsMenuStep({ step, targetName, onStep }: {
  readonly step: number;
  readonly targetName: string;
  readonly onStep: (next: number) => void;
}) {
  return (
    <section className="pop-sec" data-testid="paint-ops-step">
      <div className="pop-row">
        <span className="pop-title">步长</span>
        <input
          type="number"
          data-testid="paint-step-px"
          aria-label="方向键步长"
          min={0.1}
          max={40}
          step={0.5}
          value={step}
          title="方向键每次移动多少屏幕像素"
          onChange={(event) => onStep(Number(event.target.value))}
        />
        <span>px</span>
      </div>
      <div className="pop-hint" data-testid="paint-ops-step-hint">
        {`方向键移动 ${targetName === '' ? '选中内容' : targetName}`}
      </div>
    </section>
  );
}
