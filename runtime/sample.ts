// 关键帧采样的公共内核（实例轨道与镜头轨道共用，一份事实一处定义）。
//
// 口径：keys 按 t 升序且非空；t 在首帧之前 / 末帧之后夹到端点值；
// 落在一段 [from.t, to.t) 内时：hold 保持前值，其余按 from.ease 缓动后插值。
import type { CoreEase } from '../contract/schema/clip-core.ts';
import { clamp01, eased, lerp } from './time.ts';

export interface SampleKey {
  readonly t: number;
  readonly ease?: CoreEase;
}

/** 通用关键帧采样；`valueOf` 取出关键帧上的值，`mix` 在已缓动的进度 p 上合成两端。 */
export function sampleKeyed<K extends SampleKey, V>(
  keys: readonly K[],
  t: number,
  valueOf: (key: K) => V,
  mix: (from: V, to: V, p: number) => V,
): V {
  const first = keys[0] as K;
  const last = keys[keys.length - 1] as K;
  if (t <= first.t) return valueOf(first);
  if (t >= last.t) return valueOf(last);
  for (let i = 0; i < keys.length - 1; i += 1) {
    const from = keys[i] as K;
    const to = keys[i + 1] as K;
    if (t < from.t || t >= to.t) continue;
    if (from.ease === 'hold') return valueOf(from);
    const p = clamp01((t - from.t) / (to.t - from.t));
    return mix(valueOf(from), valueOf(to), eased(from.ease === 'inOut' ? 'inOut' : 'linear', p));
  }
  return valueOf(last);
}

/** 数值轨道的线性插值 mix（角度轨道用最短弧的版本，不在这里）。 */
export const lerpMix = (from: number, to: number, p: number): number => lerp(from, to, p);