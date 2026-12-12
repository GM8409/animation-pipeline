// 骨架姿态的归点面板参数：类型、默认值与打包函数。
// 坞与外壳都从这里取同一份形状，避免在 JSX 里再摊一遍字段。
import type { BoneNode } from '../../runtime/bones.ts';
import type { PaintWeightHandle } from './usePaintWeight.ts';

export interface PaintWeightMarks {
  readonly method: 'range' | 'brush';
  readonly onMethod: (next: 'range' | 'brush') => void;
  readonly wtR: number;
  readonly onWtR: (next: number) => void;
  readonly onApplyRange: () => void;
  readonly message: string | null;
  readonly showBuffer: boolean;
  readonly showPreOutline: boolean;
  readonly onShowBuffer: (next: boolean) => void;
  readonly onShowPreOutline: (next: boolean) => void;
}

export const DEFAULT_WEIGHT_MARKS: PaintWeightMarks = {
  method: 'range',
  onMethod: () => undefined,
  wtR: 0,
  onWtR: () => undefined,
  onApplyRange: () => undefined,
  message: null,
  showBuffer: true,
  showPreOutline: true,
  onShowBuffer: () => undefined,
  onShowPreOutline: () => undefined,
};

/** 姿态坞那一份：开关 / 方法直接读会话，半径与范围应用写到当前骨。 */
export function poseWeightMarks(options: {
  readonly weight: PaintWeightHandle;
  readonly node: BoneNode | null;
  readonly path: string;
  readonly onBone: (path: string, change: { readonly k: 'wtR'; readonly bone: string; readonly wtR: number }) => void;
}): PaintWeightMarks {
  const { weight, node, path, onBone } = options;
  return {
    method: weight.method,
    onMethod: weight.setMethod,
    wtR: node?.wtR ?? 0,
    onWtR: (next) => {
      if (node !== null) onBone(path, { k: 'wtR', bone: node.id, wtR: next });
    },
    onApplyRange: weight.applyRange,
    message: weight.message,
    showBuffer: weight.showBuffer,
    showPreOutline: weight.showPreOutline,
    onShowBuffer: weight.setShowBuffer,
    onShowPreOutline: weight.setShowPreOutline,
  };
}
