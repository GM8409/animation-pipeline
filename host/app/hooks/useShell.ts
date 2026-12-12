// F11-1 · 壳的数据层：一次把"读哪里、改哪里"全接好，`AppShell` 只留"落结果"
//
// 拆出来的理由是 `check-size` 的硬线（函数 ≤80 行）：竖条 + 工具条 + 侧栏两视图之后，
// 壳的取数段与 JSX 挤在同一个函数里已经 104 行。拆法就是那条修法说的"取数与落结果"：
// 这里只管取数与命令，不出现任何 JSX。
import { useState } from 'react';
import { useSnap } from '../../store/useSnap.ts';
import { perf } from '../../perf.ts';
import { sceneStore, timelineStore } from '../state.ts';
import { totalDuration } from '../commands.ts';
import { useSceneLoad } from './useSceneLoad.ts';
import { useStage } from './useStage.ts';
import { useEditClip } from './useEditClip.ts';
import { useInstanceOps } from './useInstanceOps.ts';
import { useBoneEdit } from './useBoneEdit.ts';
import { useBoneDelete } from './useBoneDelete.ts';
import { useUndo } from './useUndo.ts';
import type { SideView } from '../Rail.tsx';

export function useShell() {
  perf().renders += 1;
  const state = useSnap(sceneStore, (snapshot) => snapshot);
  const t = useSnap(timelineStore, (snapshot) => snapshot.t);
  const playing = useSnap(timelineStore, (snapshot) => snapshot.playing);
  const selectedId = useSnap(timelineStore, (snapshot) => snapshot.selectedId);
  const mode = useSnap(timelineStore, (snapshot) => snapshot.mode);
  const selection = useSnap(timelineStore, (snapshot) => snapshot.selection);
  const bid = useSnap(timelineStore, (snapshot) => snapshot.bid);
  const stage = useStage(state.scene, state.root);
  const edits = useEditClip();
  const bones = useBoneEdit();
  const boneDrop = useBoneDelete();
  const undo = useUndo();
  const instances = useInstanceOps(stage, state.scene, t);
  // 面板态（F11-1）：竖条管"哪个视图 + 收不收"。它没有跨页面的意义，不进 store
  //（store 只装"要能撤销 / 要能被探针读"的东西）。
  const [view, setView] = useState<SideView>('projects');
  const [sideOpen, setSideOpen] = useState(true);
  useSceneLoad(state.root);
  return {
    state,
    t,
    playing,
    selectedId,
    mode,
    selection,
    bid,
    stage,
    edits,
    bones,
    boneDrop,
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
