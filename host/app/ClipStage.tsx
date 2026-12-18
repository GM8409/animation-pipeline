// 画布这一块：整幅画布（绘画台同款视口）+ 空段 EmptyState + 可选摄像区蒙版。
import type { Stage } from '@runtime/render.ts';
import { CanvasArea } from '@app/CanvasArea.tsx';
import { StageEmpty } from '@app/StageEmpty.tsx';

export interface ClipStageProps {
  readonly stage: Stage | null;
  /** 这一段是不是空的（无行为块、无字幕）。 */
  readonly blank: boolean;
  /** 顶部「摄像区」按钮：开了才画四周压暗、中间挖洞的取景蒙版。 */
  readonly camMask: boolean;
  readonly onPick: () => void;
  readonly onPaint: () => void;
}

export function ClipStage({ stage, blank, camMask, onPick, onPaint }: ClipStageProps) {
  return (
    <main className="stage clip-canvas-stage" data-testid="clip-stage" style={{ position: 'relative' }}>
      {stage === null ? <p className="note">建素材…</p> : <CanvasArea stage={stage} camMask={camMask} />}
      {blank ? <StageEmpty onPick={onPick} onPaint={onPaint} /> : null}
    </main>
  );
}