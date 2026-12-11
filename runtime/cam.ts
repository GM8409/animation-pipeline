// B4a · 取景关键帧插值：段内时刻 → 这一刻的取景矩形
//
// **只有一个出口**。之前 `render.ts` 有三处各读一次 `clip.cam.keys[0]`（`layoutFor`、
// `render` 里的 `camRect`、`screenBoxOf`），多关键帧一进来，三处就会各算各的。
//
// 三条纪律：
//   1. **单 key 不进插值代码**：直接返回同一个 rect（`toBe` 可测）。少一条分支就少一种边界。
//   2. **前后夹取而不外推**：`local` 落在首 key 之前/末 key 之后就用端点。外推会让"最后一帧"
//      比"最后一个关键帧"更远，出片尾帧最容易看出来。
//   3. **顺序由加载期保证**：这里**不排序**。静默排序会让"文件里的书写顺序"与"求值顺序"
//      不一致——改一个字就跳帧，而改的人以为自己只改了数字。降序在 `CamTrackSchema` 里被拒。
import type { Box, Secs } from '../contract/types.ts';
import round4 from './round.ts';

export interface CamKey {
  readonly at: Secs;
  readonly rect: Box;
}

const lerp = (a: number, b: number, p: number): number => round4(a + (b - a) * p);

/** 段内 `local` 秒的取景矩形。调用方保证 `keys` 非空且按 `at` 升序（schema 已查）。 */
export function camAt(keys: readonly CamKey[], local: Secs): Box {
  const first = keys[0];
  if (first === undefined) throw new Error('取景没有任何关键帧：没有取景就没有画面');

  const last = keys[keys.length - 1] ?? first;
  if (local <= first.at) return first.rect;
  if (local >= last.at) return last.rect;

  for (let index = 1; index < keys.length; index += 1) {
    const a = keys[index - 1];
    const b = keys[index];
    if (a === undefined || b === undefined) continue;
    if (local >= b.at) continue;
    const span = b.at - a.at;
    if (!(span > 0)) throw new Error(`取景关键帧的 at 必须严格递增：${a.at} → ${b.at}`);
    const p = (local - a.at) / span;
    return {
      x: lerp(a.rect.x, b.rect.x, p),
      y: lerp(a.rect.y, b.rect.y, p),
      w: lerp(a.rect.w, b.rect.w, p),
      h: lerp(a.rect.h, b.rect.h, p),
    };
  }
  return last.rect;
}
