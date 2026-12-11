// B3b · 把 `scene` 变成可渲染的 `stage`（一个 effect，不做别的）
//
// 单独一个文件的原因只有一个：这一步是 async（`code` 引擎要 import 代码），
// 而它失败时要写进 `__perf.errors` 让探针看见——塞在 AppShell 里会把壳撑成一团。
import { useEffect, useState } from 'react';
import type { Stage } from '../../../runtime/render.ts';
import { buildStage } from '../../../runtime/render.ts';
import { noteError } from '../../perf.ts';
import { createCodeLoader } from '../../store/codeLoader.ts';
import type { Scene } from '../../store/dispatch.ts';

export function useStage(scene: Scene | null, root: string | null): Stage | null {
  const [stage, setStage] = useState<Stage | null>(null);

  useEffect(() => {
    if (scene === null || root === null) {
      setStage(null);
      return;
    }
    let alive = true;
    buildStage(scene.project, scene.clips, scene.prototypes, { loadCode: createCodeLoader(root) })
      .then((built) => {
        if (alive) setStage(built);
      })
      .catch((error: unknown) => {
        noteError(error);
        if (alive) setStage(null);
      });
    return () => {
      alive = false;
    };
  }, [scene, root]);

  return stage;
}
