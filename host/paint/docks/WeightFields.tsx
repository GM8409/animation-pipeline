// 归点坞的两种模式字段（P2 从 `PaintWeightDock.tsx` 切出）：手动笔刷 / 范围半径。
//
// 两者都只吃 `PaintWeightHandle`（会话状态）与当前骨：不动画布、不写盘。
import type { BoneEdit, BoneNode } from '../../../runtime/bones.ts';
import type { PaintWeightHandle } from '../hooks/usePaintWeight.ts';
import { RadiusInput } from './RadiusInput.tsx';

export function WeightBrushFields({ weight }: { readonly weight: PaintWeightHandle }) {
  return (
    <>
      <label className="row">
        <span>笔刷大小</span>
        <input
          type="range"
          className="grow"
          data-testid="paint-weight-radius"
          min={0.02}
          max={0.4}
          step={0.01}
          value={weight.radiusRatio}
          onChange={(event) => weight.setRadius(Number(event.currentTarget.value))}
        />
        <span className="note">{weight.radiusRatio.toFixed(2).replace(/^0/, '')}</span>
      </label>
      <div className="btns">
        <button
          type="button"
          data-testid="paint-weight-add"
          data-on={weight.weightMode === 'add' ? '1' : undefined}
          title="添加影响：把当前骨刷到权重 1（其余骨按原比例保留）"
          onClick={() => weight.setWeightMode('add')}
        >
          添加影响
        </button>
        <button
          type="button"
          data-testid="paint-weight-remove"
          data-on={weight.weightMode === 'remove' ? '1' : undefined}
          title="移除影响：去掉当前骨对这个点的影响（摘空后该点保持静止），按住 Alt 也可临时切换"
          onClick={() => weight.setWeightMode('remove')}
        >
          移除影响 Alt
        </button>
      </div>
    </>
  );
}

export function WeightRangeFields({ weight, node, path, onBone, onBoneLive, onBoneLiveEnd }: {
  readonly weight: PaintWeightHandle;
  readonly node: BoneNode | null;
  readonly path: string;
  readonly onBone: (path: string, change: { readonly k: 'wtR'; readonly bone: string; readonly wtR: number }) => void;
  readonly onBoneLive?: (path: string, change: BoneEdit, session: string) => void;
  readonly onBoneLiveEnd?: () => void;
}) {
  const previewRadius = (next: number): void => {
    if (node === null) return;
    const change: BoneEdit = { k: 'wtR', bone: node.id, wtR: next };
    if (onBoneLive === undefined) onBone(path, change);
    else onBoneLive(path, change, `wtR:${node.id}`);
  };
  return (
    <>
      <label className="row">
        <span>影响半径</span>
        <RadiusInput
          value={node?.wtR ?? 0}
          disabled={node === null}
          testId="paint-weight-wtr"
          title="当前骨的范围归点半径；输入时实时刷新缓冲区，0 表示不参与范围归点"
          onLive={previewRadius}
          onEnd={onBoneLiveEnd}
        />
      </label>
      <div className="btns">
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

