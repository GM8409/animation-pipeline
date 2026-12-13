// B8m · 归点视图的宿主出口
//
// `fig-weight.ts` 在解释器里读 `Part`；绘画台只拿得到 `Prototype`。这一层把引擎判断收掉，
// 对非 fig 素材返回空视图，host 不 import 引擎私有形状。
import type { Prototype } from '../contract/schema/prototype.ts';
import {
  applyWeightRow,
  brushIndicesAt,
  hasResettableWeights as figResettable,
  multiRangeOf as figMultiRangeOf,
  rangeCountOf as figRangeCountOf,
  rangePatchesOf,
  weightViewOf as figWeightViewOf,
} from './interpreters/fig-weight.ts';
import type { MultiRange, WeightOp, WeightPatch, WeightPointState, WeightPointView, WeightRow, WeightRows, WeightView } from './interpreters/fig-weight.ts';

export type { MultiRange, WeightOp, WeightPatch, WeightPointState, WeightPointView, WeightRow, WeightRows, WeightView };

const EMPTY: WeightView = { parts: [], total: 0, one: 0, multi: 0, off: 0 };

/** 选中骨可显示 / 可写的点；`replace` 是笔刷进行中的临时表。 */
export function weightViewOf(
  proto: Prototype,
  bone: string,
  replace: Readonly<Record<string, WeightRows>> = {},
): WeightView {
  return proto.engine === 'fig' ? figWeightViewOf(proto, bone, replace) : EMPTY;
}

/** 范围归点：按 `bone.wtR` 生成权重补丁；非 fig 原样返回空。 */
export function rangeWeightPatchesOf(proto: Prototype, bone: string): readonly WeightPatch[] {
  return proto.engine === 'fig' ? rangePatchesOf(proto, bone) : [];
}

/** 多骨共同能力：目标骨数 / 半径内点数 / 一次 `weightsAll` 的补丁；非 fig 全空。 */
export function multiRangeOf(proto: Prototype, bones: readonly string[]): MultiRange {
  return proto.engine === 'fig' ? figMultiRangeOf(proto, bones) : { targets: 0, count: 0, patches: [] };
}

/** 该骨半径内的点数（范围坞的「半径内 N 点」）。 */
export function rangeCountOf(proto: Prototype, bone: string): number {
  return proto.engine === 'fig' ? figRangeCountOf(proto, bone) : 0;
}

/** 还有没有可重置的权重（骨 wtR 或非基线 wts）。 */
export function hasResettableWeights(proto: Prototype): boolean {
  return proto.engine === 'fig' ? figResettable(proto) : false;
}

export { applyWeightRow, brushIndicesAt };
