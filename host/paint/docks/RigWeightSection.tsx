// 骨架结构里的「权重」分区：对齐 draw `#dock-rig` 的 `#skWeightSect`。
//
// 归点方式（范围 / 手动）与归点坞共用同一个 `PaintWeightHandle`：
//   范围 → 影响半径 + 显示缓冲区 + 应用 / 重置权重；
//   手动 → 指向归点坞的笔刷控件，在画布上涂抹。
// 这里只负责布局和把数值/动作交给 `weight` / `onBone`，不复制权重算法。
import type { BoneEdit } from '../../../runtime/bones.ts';
import { DockSection } from '../../components/dock/DockSection.tsx';
import type { PaintWeightHandle } from '../hooks/usePaintWeight.ts';
import { RadiusInput } from './RadiusInput.tsx';

export interface RigWeightSectionProps {
  readonly weight: PaintWeightHandle;
  readonly bone: string;
  readonly path: string;
  readonly wtR: number;
  /** 当前骨是否已有绑定实例：与「已绑定」区空状态一致，也决定重置权重是否可用。 */
  readonly hasBound: boolean;
  readonly onBone: (path: string, change: BoneEdit) => void;
  readonly onBoneLive?: (path: string, change: BoneEdit, session: string) => void;
  readonly onBoneLiveEnd?: () => void;
}

function WeightRangeFields({
  weight,
  wtR,
  hasBound,
  previewRadius,
  onBoneLiveEnd,
}: {
  readonly weight: PaintWeightHandle;
  readonly wtR: number;
  readonly hasBound: boolean;
  readonly previewRadius: (next: number) => void;
  readonly onBoneLiveEnd?: () => void;
}) {
  return (
    <>
      <label className="row">
        <span>影响半径</span>
        <RadiusInput
          value={wtR}
          disabled={!hasBound}
          testId="rig-weight-wtr"
          title="当前骨的范围归点半径；输入时实时刷新缓冲区，0 表示不参与范围归点"
          onLive={previewRadius}
          onEnd={onBoneLiveEnd}
        />
      </label>
      <label className="row">
        <span>显示缓冲区</span>
        <input
          type="checkbox"
          data-testid="rig-weight-buffer"
          checked={weight.showBuffer}
          onChange={(event) => weight.setShowBuffer(event.currentTarget.checked)}
        />
      </label>
      <div className="btns">
        <button
          type="button"
          data-testid="rig-weight-apply"
          disabled={!hasBound || wtR <= 0}
          title="按当前骨的影响半径，把它绑定实例的点权重写进权重表；半径外摘掉这根骨"
          onClick={weight.applyRange}
        >
          应用
        </button>
        <button
          type="button"
          data-testid="rig-weight-reset"
          disabled={!hasBound || !weight.canReset}
          title="整个骨架回到全刚体：清掉所有实例的逐点归点，所有骨影响半径归 0"
          onClick={weight.resetWeights}
        >
          重置权重
        </button>
      </div>
    </>
  );
}

export function RigWeightSection({ weight, bone, path, wtR, hasBound, onBone, onBoneLive, onBoneLiveEnd }: RigWeightSectionProps) {
  const isRange = weight.method === 'range';
  const previewRadius = (next: number): void => {
    const change: BoneEdit = { k: 'wtR', bone, wtR: next };
    if (onBoneLive === undefined) onBone(path, change);
    else onBoneLive(path, change, `wtR:${bone}`);
  };
  return (
    <DockSection title="权重" defaultOpen testId="rig-weight-sect">
      <div className="row">
        <span>归点方法</span>
        <div className="seg" role="group" aria-label="归点方法">
          <button
            type="button"
            className={isRange ? 'on' : undefined}
            data-testid="rig-weight-method-range"
            data-on={isRange ? '1' : undefined}
            onClick={() => weight.setMethod('range')}
          >
            范围
          </button>
          <button
            type="button"
            className={isRange ? undefined : 'on'}
            data-testid="rig-weight-method-brush"
            data-on={isRange ? undefined : '1'}
            disabled={!weight.active && !weight.canActivate}
            title={weight.active ? '退出归点笔刷（回范围）' : (weight.canActivate ? '进入归点笔刷' : weight.reason)}
            onClick={() => weight.setMethod('brush')}
          >
            手动
          </button>
        </div>
      </div>
      {isRange ? (
        <WeightRangeFields
          weight={weight}
          wtR={wtR}
          hasBound={hasBound}
          previewRadius={previewRadius}
          onBoneLiveEnd={onBoneLiveEnd}
        />
      ) : (
        <p className="note" data-testid="rig-weight-brush-note">
          手动：在「归点」坞里选添加 / 移除影响与笔刷大小，然后到画布上刷点。
        </p>
      )}
      {weight.message === null ? null : (
        <p className="note" data-testid="rig-weight-message" style={{ color: 'var(--warn)' }}>
          {weight.message}
        </p>
      )}
    </DockSection>
  );
}