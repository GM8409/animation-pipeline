// F11-1 · 壳的数据层：一次把“读哪里、改哪里”全接好，`AppShell` 只留“落结果”
//
// 2026-12-13：剪辑页不再实例化 `useBoneEdit` / `useBoneDelete`。姿态只读通道要写
// `pose:<骨>` 行为时走 `usePoseEdit`（写 clip，不写 proto.json），所以这里只留它。
import { useState } from 'react';
import { clipAt } from '../../../runtime/render.ts';
import { useSnap } from '../../store/useSnap.ts';
import { perf } from '../../perf.ts';
import { sceneStore } from '../../scene-store.ts';
import { moveStatusStore, timelineStore } from '../state.ts';
import { totalDuration } from '../commands.ts';
import { noteNudge } from '../nudge-merge.ts';
import { useSceneLoad } from './useSceneLoad.ts';
import { useJumpIn } from './useJumpIn.ts';
import { useStage } from './useStage.ts';
import { useEditClip } from './useEditClip.ts';
import { useInstanceOps } from './useInstanceOps.ts';
import { useMoveInstance } from './useMoveInstance.ts';
import { usePoseEdit } from './usePoseEdit.ts';
import { useUndo } from './useUndo.ts';
import type { SideView } from '../Rail.tsx';

export function useShell() {
  perf().renders += 1;
  const state = useSnap(sceneStore, (snapshot) => snapshot);
  const t = useSnap(timelineStore, (snapshot) => snapshot.t);
  const playing = useSnap(timelineStore, (snapshot) => snapshot.playing);
  const selectedId = useSnap(timelineStore, (snapshot) => snapshot.selectedId);
  const selection = useSnap(timelineStore, (snapshot) => snapshot.selection);
  const bid = useSnap(timelineStore, (snapshot) => snapshot.bid);
  const moveStatus = useSnap(moveStatusStore, (snapshot) => snapshot.text);
  const stage = useStage(state.scene, state.root);
  const edits = useEditClip();
  const poses = usePoseEdit();
  const undo = useUndo();
  const instances = useInstanceOps(stage, state.scene, t);
  const moves = useMoveInstance();
  /**
   * 方向键微移：拖不准（或点不中那一下）时的退路，一次一步、一次一层撤销。
   * 复用拖动的写盘口，所以"平移只改 appear 与 move.to"这条规则只有一份。
   */
  const nudge = (dx: number, dy: number): void => {
    if (stage === null || state.root === null) return;
    const ids = selection.shapes.length > 0 ? selection.shapes : selectedId === null ? [] : [selectedId];
    if (ids.length === 0) return;
    // 连按算一步撤销：不合并的话按 10 次方向键，Ctrl+Z 得按 10 次才回原位。
    noteNudge(state.root);
    void moves.move(clipAt(stage, t).clip.id, ids, { dx, dy });
  };
  // 面板态（F11-1）：竖条管“哪个视图 + 收不收”。它没有跨页面的意义，不进 store
  //（store 只装“要能撤销 / 要能被探针读”的东西）。
  const [view, setView] = useState<SideView>('projects');
  // 左侧副栏（段 / 层）默认展开，照绘画台「素材」副栏的初始态；竖条本身另有 mini 态（52px 图标条）。
  const [sideOpen, setSideOpen] = useState(true);
  const [railMini, setRailMini] = useState(false);
  useSceneLoad(state.root);
  useJumpIn(state.scene);
  return {
    state,
    t,
    playing,
    selectedId,
    selection,
    bid,
    moveStatus,
    stage,
    edits,
    poses,
    undo,
    instances,
    moves,
    nudge,
    view,
    setView,
    sideOpen,
    setSideOpen,
    railMini,
    setRailMini,
    total: totalDuration(),
  };
}

export type Shell = ReturnType<typeof useShell>;


