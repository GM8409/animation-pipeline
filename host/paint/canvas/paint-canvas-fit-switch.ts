// 对象态 ↔ 编辑态切换时的视角，照 draw 的 `beginEditView` / `restoreEditView`（`apps/paint/src/view.js:97-130`）。
//
// draw 的口径：
//   1. 进编辑：有**未提交的脏草稿**且这个编辑对象（实例 / 骨）存过编辑视角 → 恢复上次离开时的视角；
//      否则 fit 到当前作用域（点线面 = 当前实例，编辑骨 = 选中骨树，见 paint-fit-scope.ts）。
//   2. 出编辑：把进编辑前的对象态视角原样还回去；有脏草稿才把当前编辑视角按 key 存下来，
//      干净 / 提交 / 取消后不存（所以"无编辑痕迹的实例"下次进编辑一定重新 fit 且居中）。
//   3. 编辑态内部换点 / 线 / 面 / 骨不重新 fit（draw `retargetEditView` 只改 key）。
import { useEffect, useRef } from 'react';
import type { Viewport } from '../../viewport.ts';
import type { PaintEditSub } from './paint-points.ts';

export interface FitSwitchInput {
  readonly edit: boolean;
  readonly editSub: PaintEditSub;
  readonly part: string | null;
  /** 当前素材 id：换素材就重新适配，编辑视角也按它分桶。 */
  readonly key: string;
  /** 当前素材有没有未提交的脏草稿（不管此刻在哪个模式）：只有它才恢复 / 保留编辑视角。 */
  readonly draftHeld: boolean;
}

function editViewKeyOf(input: FitSwitchInput): string {
  if (!input.edit) return '';
  if (input.editSub === 'bone') return 'bone';
  return input.part === null ? '' : `shape:${input.part}`;
}

export function useCanvasFitOnModeSwitch(
  viewRef: { current: Viewport | null },
  fitRef: { current: unknown },
  input: FitSwitchInput,
  repaint: () => void,
): void {
  const { edit, editSub, part, key, draftHeld } = input;
  /** 进编辑前的对象态视角（null 表示"当时就用着适配视图"）。 */
  const objectView = useRef<Viewport | null>(null);
  /** 编辑视角缓存：只给有脏草稿的对象恢复（draw 的 `editResumeViews`，按 shape / bone 分键）。 */
  const editViews = useRef<Record<string, Viewport | null>>({});
  const prevEdit = useRef<boolean | null>(null);
  const prevKey = useRef<string>('');
  const activeEditKey = useRef<string>('');
  const editKey = editViewKeyOf(input);

  useEffect(() => {
    const changed = prevEdit.current !== null && prevEdit.current !== edit;
    const pieceChanged = prevKey.current !== key;
    prevEdit.current = edit;
    prevKey.current = key;
    if (pieceChanged) {
      fitRef.current = null;
      viewRef.current = null;
      activeEditKey.current = editKey;
      repaint();
      return;
    }
    if (!changed) {
      if (edit) activeEditKey.current = editKey;
      return;
    }
    if (edit) {
      objectView.current = viewRef.current;
      activeEditKey.current = editKey;
      const cached = draftHeld && editKey !== '' && Object.prototype.hasOwnProperty.call(editViews.current, editKey)
        ? editViews.current[editKey]
        : undefined;
      fitRef.current = null; // 作用域变了：下一帧按新作用域重算 fit（顶层「适配」也走这份）
      viewRef.current = cached === undefined ? null : cached;
    } else {
      const leavingKey = activeEditKey.current;
      if (leavingKey !== '') {
        if (draftHeld) editViews.current[leavingKey] = viewRef.current;
        else delete editViews.current[leavingKey];
      }
      activeEditKey.current = '';
      fitRef.current = null; // 回到对象态范围，下次适配 / 双击按全素材重算
      viewRef.current = objectView.current;
      objectView.current = null;
    }
    repaint();
  }, [edit, editSub, part, key, draftHeld, viewRef, fitRef, repaint]);
}