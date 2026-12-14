// 下一个 `b<N>`：现有 bid 里数字最大的那个 +1。不按条数——删过块之后也不会撞。
//
// 单独一个小件（2026-12-15）：造实例（`patch.ts`）与造块（`patch-add.ts`）都要发新号，
// 两边各写一份就会出现"加实例拿到 b9、加块又拿到 b9"这种同段重号的落盘。
import type { Clip } from '../../contract/schema/clip.ts';

export const nextBid = (clip: Clip): string => {
  let max = 0;
  for (const behavior of clip.behaviors) {
    const matched = /^b(\d+)$/.exec(behavior.bid);
    if (matched !== null) max = Math.max(max, Number(matched[1]));
  }
  return `b${max + 1}`;
};
