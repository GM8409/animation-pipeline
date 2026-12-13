// 画布本体（P2：从 `PaintStage.tsx` 切出）。这里只做三件事：挡住非 fig 素材、
// 给画布一把按素材换代的 key、把舞台状态交给 `canvasViewOf` 摊成画布字段。
//
// 字段怎么摊（以及"为什么不直接展开 props"）见 `paint-stage-canvas-props.ts`。
import { PaintCanvas } from './PaintCanvas.tsx';
import type { PaintStageProps } from './paint-stage-model.ts';
import { canvasViewOf } from './paint-stage-canvas-props.ts';

export function PaintStageCanvas(props: PaintStageProps) {
  const { found } = props;
  // code 素材由 `PaintStage` 挡在前面，这里再收窄一次是给类型看：画布只认 fig。
  if (found === null || found.proto.engine !== 'fig') return null;
  return <PaintCanvas key={found.proto.kind} proto={found.proto} {...canvasViewOf(props)} />;
}
