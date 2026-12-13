// 右键菜单的「步长」行（draw `#popStep`）：只在选了实例时露出；骨没有键盘微调。
// P2 从 `PaintOpsMenu.tsx` 切出。
export function OpsMenuStep({ step, targetName, onStep }: {
  readonly step: number;
  readonly targetName: string;
  readonly onStep: (next: number) => void;
}) {
  return (
    <div
      className="paint-ops-step"
      data-testid="paint-ops-step"
      style={{ borderTop: '1px solid #343442', marginTop: 3, padding: '5px 6px 0' }}
    >
      <label className="muted" style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12 }}>
        步长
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
          style={{ width: 62 }}
        />
        px
      </label>
      <p className="muted" data-testid="paint-ops-step-hint" style={{ margin: '3px 0 0', fontSize: 11 }}>
        {`方向键移动 ${targetName === '' ? '选中内容' : targetName}`}
      </p>
    </div>
  );
}
