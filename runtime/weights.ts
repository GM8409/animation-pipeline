// B8m · 归点视图的宿主出口
//
// `fig-weight.ts` 在解释器里读 `Part`；绘画台只拿得到 `Prototype`。这一层把引擎判断收掉，
// 对非 fig 素材返回空视图，host 不 import 引擎私有形状。
import type { Prototype } from '../contract/schema/prototype.ts';
import {
  applyWeightRow,
  brushIndicesAt,
  rangePatchesOf,
  weightViewOf as figWeightViewOf,
} from './interpreters/fig-weight.ts';
import type { WeightOp, WeightPatch, WeightPointState, WeightPointView, WeightRow, WeightRows, WeightView } from './interpreters/fig-weight.ts';

export type { WeightOp, WeightPatch, WeightPointState, WeightPointView, WeightRow, WeightRows, WeightView };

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

export { applyWeightRow, brushIndicesAt };
