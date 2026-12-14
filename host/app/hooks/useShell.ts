// F11-1 · 壳的数据层：一次把“读哪里、改哪里”全接好，`AppShell` 只留“落结果”
//
// 2026-12-13：剪辑页不再实例化 `useBoneEdit` / `useBoneDelete`。姿态只读通道要写
// `pose:<骨>` 行为时走 `usePoseEdit`（写 clip，不写 proto.json），所以这里只留它。
import { useState } from 'react';
import { useSnap } from '../../store/useSnap.ts';
import { perf } from '../../perf.ts';
import { moveStatusStore, sceneStore, timelineStore } from '../state.ts';
import { totalDuration } from '../commands.ts';
import { useSceneLoad } from './useSceneLoad.ts';
import { useStage } from './useStage.ts';
import { useEditClip } from './useEditClip.ts';
import { useInstanceOps } from './useInstanceOps.ts';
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
  // 面板态（F11-1）：竖条管“哪个视图 + 收不收”。它没有跨页面的意义，不进 store
  //（store 只装“要能撤销 / 要能被探针读”的东西）。
  const [view, setView] = useState<SideView>('projects');
  const [sideOpen, setSideOpen] = useState(true);
  useSceneLoad(state.root);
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
    view,
    setView,
    sideOpen,
    setSideOpen,
    total: totalDuration(),
  };
}

export type Shell = ReturnType<typeof useShell>;

