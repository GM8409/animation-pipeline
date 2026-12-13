// 骨架姿态的归点显示参数：类型、默认值与打包函数。
// 姿态只做检查（缓冲 / 前置轮廓），不摆方法、半径或应用入口——那些归编辑 · 骨架的归点坞。
import type { PaintWeightHandle } from '../hooks/usePaintWeight.ts';

export interface PaintWeightMarks {
  readonly showBuffer: boolean;
  readonly showPreOutline: boolean;
  readonly onShowBuffer: (next: boolean) => void;
  readonly onShowPreOutline: (next: boolean) => void;
}

export const DEFAULT_WEIGHT_MARKS: PaintWeightMarks = {
  showBuffer: true,
  showPreOutline: true,
  onShowBuffer: () => undefined,
  onShowPreOutline: () => undefined,
};

/** 姿态坞那一份：两个显示开关直接读写会话状态。 */
export function poseWeightMarks(options: { readonly weight: PaintWeightHandle }): PaintWeightMarks {
  const { weight } = options;
  return {
    showBuffer: weight.showBuffer,
    showPreOutline: weight.showPreOutline,
    onShowBuffer: weight.setShowBuffer,
    onShowPreOutline: weight.setShowPreOutline,
  };
}
