// 应用外壳：**一个 app 两个区域**（绘画台 / 剪辑）。
//
// 这不是两套页面：同一个入口、同一个 `sceneStore`、同一个工程目录。顶栏只负责切区域；
// 两边的读盘都走同一个 writer（`/scene` 给工程 + 素材，`/doc` 给剪辑文档）。
import { useState } from 'react';
import type { Project } from '../../contract/schema/project.ts';
import { useSnap } from '../store/useSnap.ts';
import { sceneStore } from '../scene-store.ts';
import { targetOf } from '../open-project.ts';
import { useSceneLoad } from './hooks/useSceneLoad.ts';
import { PaintArea, PaintEarly } from '../paint/PaintShell.tsx';
import { ClipShell } from '../clip/ClipShell.tsx';

type Area = 'paint' | 'clip';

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

  return (
    <div className="anim-app">
      <header className="anim-bar">
        <span className="anim-brand">anim</span>
        <nav className="anim-tabs" aria-label="区域">
          <button type="button" className={area === 'paint' ? 'on' : ''} onClick={() => pick('paint')}>
            绘画台
          </button>
          <button type="button" className={area === 'clip' ? 'on' : ''} onClick={() => pick('clip')}>
            剪辑
          </button>
        </nav>
        <span className="anim-root" title={state.root ?? ''}>
          {state.root ?? '未打开工程'}
        </span>
      </header>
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
          />
        )}
      </div>
    </div>
  );
}