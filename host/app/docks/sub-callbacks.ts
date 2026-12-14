// 字幕的三个回调 → 坞要的那些 props（`Editor` 的 `Docks` 贴着 80 行门禁，这四行 λ 单独放）。
//
// 为什么要包一层：坞收的是 `(bid, patch) => void`，而 hook 收的是 `(clipId, bid, patch)`。
// 三个坞传同一份，`clip === null` 时全部静默——与 `Editor` 里 `onRemove` 的写法同一条纪律。
import type { Clip } from '../../../contract/schema/clip.ts';
import type { SubEditHandle } from '../hooks/useSubEdit.ts';
import type { SubPatch } from '../patch-subs.ts';

export interface SubCallbacks {
  readonly onSubAdd: (at: number) => void;
  readonly onSubPatch: (bid: string, patch: SubPatch) => void;
  readonly onSubRemove: (bid: string) => void;
}

export function subCallbacks(clip: Clip | null, subs: SubEditHandle): SubCallbacks {
  return {
    onSubAdd: (at) => {
      if (clip !== null) void subs.add(clip.id, { at });
    },
    onSubPatch: (bid, patch) => {
      if (clip !== null) void subs.patch(clip.id, bid, patch);
    },
    onSubRemove: (bid) => {
      if (clip !== null) void subs.remove(clip.id, bid);
    },
  };
}