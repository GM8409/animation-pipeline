// 画布这一块：孤岛 + 空段 EmptyState。从 Editor 拆出来，函数体才不顶 80 行硬线。
import type { Stage } from '../../runtime/render.ts';
import { CanvasArea } from './CanvasArea.tsx';
import { StageEmpty } from './StageEmpty.tsx';

export interface ClipStageProps {
  readonly stage: Stage | null;
  /** 这一段是不是空的（无行为块、无字幕）。 */
  readonly blank: boolean;
  readonly onPick: () => void;
  readonly onPaint: () => void;
}

export function ClipStage({ stage, blank, onPick, onPaint }: ClipStageProps) {
  return (
    <main className="stage" style={{ position: 'relative' }}>
      {stage === null ? <p className="empty">建素材…</p> : <CanvasArea stage={stage} />}
      {blank ? <StageEmpty onPick={onPick} onPaint={onPaint} /> : null}
    </main>
  );
}
