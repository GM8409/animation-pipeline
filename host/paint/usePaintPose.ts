// 姿态只活在素材页会话里：换素材清空，不写 `proto.json`。
//
// 撤销 / 重做（M0-02，draw `history.js` 的骨架平面 `SKEL_UNDO` / `SKEL_REDO`）：
// 姿态拖拽每移一帧都会递一份新的完整表，**一步一压栈**会把一次拖拽压成几十步；
// 所以按"拖拽会话"记账——`beginPose()` 在按下时调一次，把当时的表压进 `undo`，
// 之后的帧只替换当前值。复位姿态也先 `beginPose()` 再清，撤销能退回摆好的姿态。
import { useEffect, useState } from 'react';

const UNDO_MAX = 50;

export type PoseMap = Readonly<Record<string, number>>;

export function usePaintPose(kind: string | null) {
  const [pose, setPose] = useState<PoseMap>({});
  const [undo, setUndo] = useState<readonly PoseMap[]>([]);
  const [redo, setRedo] = useState<readonly PoseMap[]>([]);

  /** 拖拽 / 复位前调一次：把当前表记成"撤销回到这里"，并清掉重做。 */
  const beginPose = (): void => {
    setUndo((prev) => {
      const next = [...prev, pose];
      return next.length > UNDO_MAX ? next.slice(-UNDO_MAX) : next;
    });
    setRedo([]);
  };

  const resetPose = (): void => {
    beginPose();
    setPose({});
  };

  /** 退一步：当前表进 `redo`，上一份回来。 */
  const undoStep = (): boolean => {
    if (undo.length === 0) return false;
    const prev = undo[undo.length - 1]!;
    setUndo((items) => items.slice(0, -1));
    setRedo((items) => [...items, pose]);
    setPose(prev);
    return true;
  };

  const redoStep = (): boolean => {
    if (redo.length === 0) return false;
    const next = redo[redo.length - 1]!;
    setRedo((items) => items.slice(0, -1));
    setUndo((items) => [...items, pose]);
    setPose(next);
    return true;
  };

  useEffect(() => { setPose({}); setUndo([]); setRedo([]); }, [kind]);
  return { pose, setPose, resetPose, beginPose, undoStep, redoStep, canUndo: undo.length > 0, canRedo: redo.length > 0 };
}
