// 「加一块」的手：把选中的实例、播放头、落盘口绑成一个 `(动作) => void`。
//
// 为什么值得单独一个 hook：`Docks` 已经被尺寸门禁盯着（84 行冻结档），而这段逻辑
// 要同时读三样东西（当前段的 clip、播放头的 local、当前帧里选中的实例），
// 塞在组件里就是四行"只有这里用得上的胶水"。抽出来之后组件只留一句 `onAdd={onAdd}`。
import { useCallback } from 'react';
import type { Clip } from '../../../contract/schema/clip.ts';
import { newBlockFor } from '../add-block.ts';
import type { AddableVerb } from '../add-block.ts';
import { nextBid } from '../bid.ts';
import { dispatchSession } from '../commands.ts';
import type { NewBehavior } from '../patch-add.ts';

/** 只取用得上的三个量：不绑 `InstanceView` 整个类型，免得钩子跟着渲染层漂。 */
export interface SeedView {
  readonly id: string;
  readonly at: { readonly x: number; readonly y: number };
  readonly box: { readonly w: number; readonly h: number };
}

export function useAddBlock(
  clip: Clip | null,
  at: number,
  view: SeedView | undefined,
  add: (clipId: string, block: NewBehavior) => Promise<void>,
  /** 这一段在全片里的起点：加完把播放头挪到新块中间，请求换的是全片时刻。 */
  clipStart = 0,
): (action: AddableVerb) => void {
  return useCallback(
    (action: AddableVerb): void => {
      if (clip === null || view === undefined) return;
      const block = newBlockFor(clip, view.id, action, at, { x: view.at.x, y: view.at.y, w: view.box.w, h: view.box.h });
      void add(clip.id, block);
      // 加完就选中它：检查器只展开选中的那一块，不选的话"加了一块"在右栏看不出变化，
      // 人还得自己去列表里找刚加的那条。`nextBid(clip)` 与 `addBehavior` 内部算的是同一个值
      // （同一份 clip、同一套顺延规则），所以这里不用等写盘回执。
      dispatchSession({ k: 'select.bid', bid: nextBid(clip) });
      // 播放头跟着落到新块中间：不落的话点在 0.58 加了一块 1.2 的块，画面停在 0.58，
      // 人看不出这块做了什么，还得自己拖过去找（2026-12-15 手测）。
      dispatchSession({ k: 'seek', t: clipStart + block.at + block.dur / 2 });
    },
    [clip, at, view, add, clipStart],
  );
}
