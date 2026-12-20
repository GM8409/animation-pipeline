// 应用外壳：**一个 app 两个区域**（绘画 / 剪辑）。
//
// 顶部是标题栏：anim 品牌 + 工程胶囊（下拉 dock，浮层不推挤布局）+ 区域切换 + 当前工程路径。
// 工程 dock 里点打开 / 新建 / 另存 → 弹全局工程 modal（文件资源管理器式左右分区）。
// 同一个 `sceneStore`、同一个工程目录；两边的读盘都走同一个 writer。
import { useState } from 'react';
import type { Project } from '../../contract/schema/project.ts';
import { loadScene } from '../store/dispatch.ts';
import { useSnap } from '../store/useSnap.ts';
import { sceneStore } from '../scene-store.ts';
import { targetOf } from '../open-project.ts';
import { useSceneLoad } from './hooks/useSceneLoad.ts';
import { AppBar, type Area } from './AppBar.tsx';
import { ProjectModal } from './ProjectModal.tsx';
import type { Mode } from './modal/modes.ts';
import { PaintArea, PaintEarly } from '../paint/PaintShell.tsx';
import { ClipShell } from '../clip/ClipShell.tsx';

const AREA_KEY = 'anim.area';

const readArea = (): Area => {
  try {
    const saved = globalThis.localStorage?.getItem(AREA_KEY);
    return saved === 'paint' ? 'paint' : 'clip';
  } catch {
    return 'clip';
  }
};

export function AppShell() {
  const state = useSnap(sceneStore, (snapshot) => snapshot);
  useSceneLoad(state.root);
  const [area, setArea] = useState<Area>(readArea);
  // 首屏没有工程时直接弹打开 modal；用户关掉后仍可从标题栏「工程」再开。
  const [modal, setModal] = useState<Mode | null>(() => (state.root === null ? 'open' : null));

  const pick = (next: Area): void => {
    setArea(next);
    try {
      globalThis.localStorage?.setItem(AREA_KEY, next);
    } catch {
      /* 无痕模式：这一次会话里仍然有效 */
    }
  };

  const ready = state.root !== null && !state.loading && state.error === null && state.scene !== null;
  // 工程文档被子区域写完：换内存里的工程，顺手把 project.json 的新 hash 记回 hashes（下一次写的乐观锁）。
  const setProject = (project: Project, hash?: string): void => {
    sceneStore.set((prev) => {
      if (prev.scene === null) return prev;
      return {
        ...prev,
        scene: { ...prev.scene, project },
        hashes: hash === undefined ? prev.hashes : { ...prev.hashes, 'project.json': hash },
      };
    });
  };

  // 程序化素材注册 / 素材文件变动后：重读整份 /scene（会重算 prototypes 与 hashes），不整页刷新。
  const reloadScene = async (): Promise<void> => {
    const root = state.root;
    if (root === null) return;
    const target = targetOf(root);
    if (target === null) return;
    const loaded = await loadScene(target);
    sceneStore.set({ scene: loaded.scene, root, loading: false, error: null, hashes: loaded.hashes });
  };

  const openFromModal = (root: string): void => {
    setModal(null);
    sceneStore.set((prev) => ({ ...prev, root }));
  };

  return (
    <div className="anim-app">
      <AppBar root={state.root} area={area} onPick={pick} onModal={setModal} />
      <div className="anim-body">
        {!ready ? (
          <PaintEarly />
        ) : area === 'paint' ? (
          <PaintArea key={state.root} />
        ) : (
          <ClipShell
            key={state.root}
            project={state.scene!.project}
            prototypes={state.scene!.prototypes}
            target={targetOf(state.root)}
            hashes={state.hashes}
            onProjectChange={setProject}
            onReloadScene={reloadScene}
          />
        )}
      </div>
      {modal === null ? null : (
        <ProjectModal
          key={`${modal}-${state.root ?? 'none'}`}
          root={state.root}
          initialMode={modal}
          onOpen={openFromModal}
          onClose={() => setModal(null)}
        />
      )}
    </div>
  );
}