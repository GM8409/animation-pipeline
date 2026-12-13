// 归点坞的两种模式字段（P2 从 `PaintWeightDock.tsx` 切出）：手动笔刷 / 范围半径，外加两个显示开关。
//
// 三个都只吃 `PaintWeightHandle`（会话状态）与当前骨：不动画布、不写盘。
import type { BoneNode } from '../../../runtime/bones.ts';
import type { PaintWeightHandle } from '../hooks/usePaintWeight.ts';

export function WeightBrushFields({ weight }: { readonly weight: PaintWeightHandle }) {
  return (
    <>
      <div className="row" style={{ marginTop: 6 }}>
        <button type="button" data-testid="paint-weight-add" data-on={weight.weightMode === 'add' ? '1' : '0'} onClick={() => weight.setWeightMode('add')}>
          添加影响
        </button>
        <button type="button" data-testid="paint-weight-remove" data-on={weight.weightMode === 'remove' ? '1' : '0'} onClick={() => weight.setWeightMode('remove')}>
          移除影响（Alt）
        </button>
      </div>
      <div className="row" style={{ marginTop: 6 }}>
        <button type="button" data-testid="paint-weight-normal" data-on={weight.weightKind === 'normal' ? '1' : '0'} onClick={() => weight.setWeightKind('normal')}>
          正常
        </button>
        <button type="button" data-testid="paint-weight-zero" data-on={weight.weightKind === 'zero' ? '1' : '0'} onClick={() => weight.setWeightKind('zero')}>
          0 权
        </button>
      </div>
      <label className="row" style={{ marginTop: 8, alignItems: 'center' }}>
        <span>笔刷大小</span>
        <input
          type="range"
          data-testid="paint-weight-radius"
          min={0.02}
          max={0.4}
          step={0.01}
          value={weight.radiusRatio}
          onChange={(event) => weight.setRadius(Number(event.currentTarget.value))}
          style={{ flex: 1 }}
        />
        <span className="muted">{weight.radiusRatio.toFixed(2).replace(/^0/, '')}</span>
      </label>
    </>
  );
}

export function WeightRangeFields({ weight, node, path, onBone }: {
  readonly weight: PaintWeightHandle;
  readonly node: BoneNode | null;
  readonly path: string;
  readonly onBone: (path: string, change: { readonly k: 'wtR'; readonly bone: string; readonly wtR: number }) => void;
}) {
  return (
    <>
      <label className="row" style={{ marginTop: 6, alignItems: 'center' }}>
        <span>影响半径</span>
        <input
          key={`${node?.id ?? ''}:${node?.wtR ?? 0}`}
          type="number"
          data-testid="paint-weight-wtr"
          min={0}
          step={0.01}
          defaultValue={node?.wtR ?? 0}
          disabled={node === null}
          onBlur={(event) => {
            if (node === null) return;
            const value = Math.max(0, Number(event.currentTarget.value) || 0);
            if (value !== (node.wtR ?? 0)) onBone(path, { k: 'wtR', bone: node.id, wtR: value });
          }}
          style={{ width: 72 }}
        />
      </label>
      <label className="row" style={{ marginTop: 6, alignItems: 'center' }}>
        <span>半径内</span>
        <b data-testid="paint-weight-rangecount">{weight.rangeCount} 点</b>
      </label>
      <div className="row" style={{ marginTop: 6 }}>
        <button type="button" data-testid="paint-weight-range" disabled={node === null || (node.wtR ?? 0) <= 0} onClick={weight.applyRange}>
          应用范围权重
        </button>
        <button type="button" data-testid="paint-weight-reset" disabled={!weight.canReset} onClick={weight.resetWeights}>
          重置权重
        </button>
      </div>
    </>
  );
}

/** 两个预览开关：缓冲区（受哪些骨影响）/ 前置轮廓（动作前的形状）。 */
export function WeightOverlays({ weight }: { readonly weight: PaintWeightHandle }) {
  return (
    <div className="row" style={{ marginTop: 6 }}>
      <label className="muted" style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
        <input type="checkbox" data-testid="paint-weight-buffer" checked={weight.showBuffer} onChange={(event) => weight.setShowBuffer(event.currentTarget.checked)} />
        缓冲区
      </label>
      <label className="muted" style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
        <input type="checkbox" data-testid="paint-weight-preoutline" checked={weight.showPreOutline} onChange={(event) => weight.setShowPreOutline(event.currentTarget.checked)} />
        前置轮廓
      </label>
    </div>
  );
}
