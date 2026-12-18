// PAINTLAB 姿态 / IK：姿态是会话态（`usePaintPose`，不写盘），IK 链是素材事实（`figEdit` 的 `ik`）。
// 工具入口只把坞里 / 画布已有的回调变成可脚本调用，姿态解算与拖拽共用 `host/lib/pose.ts`。
import type { PaintState } from '../hooks/usePaintState.ts';
import type { PaintLab } from '../paint-lab.ts';
import { ikChainFrom, solvePoseTo } from '../ops/paint-pose.ts';
import { bonesSnapshot, figProtoOf } from './paint-lab-snapshot.ts';

export function poseOps(paint: PaintState): Pick<
  PaintLab, 'pose' | 'setPose' | 'resetPose' | 'posedBones' | 'ik' | 'setIk' | 'clearIk' | 'toggleIk' | 'ikSolve'
> {
  const writeIk = async (change: { readonly k: 'ik'; readonly chain: readonly string[] | null; readonly enabled?: boolean }): Promise<boolean> => {
    if (paint.scene.current === null) return false;
    const out = paint.actions.onBone(paint.scene.current, change);
    return out === undefined ? false : await out;
  };
  const setPose = (next: Readonly<Record<string, number>>): Readonly<Record<string, number>> => {
    const clean: Record<string, number> = {};
    for (const [id, value] of Object.entries(next ?? {})) {
      if (Number.isFinite(value)) clean[id] = value;
    }
    paint.beginPose();
    paint.setPose(clean);
    return clean;
  };
  return {
    pose: () => ({ ...paint.pose }),
    setPose,
    resetPose: () => {
      paint.resetPose();
      return {};
    },
    posedBones: () => bonesSnapshot(paint.scene.found, paint.pose),
    ik: () => (paint.ik === null ? null : { chain: [...paint.ik], enabled: paint.ikOn }),
    setIk: async (rootId) => {
      if (paint.scene.current === null) return false;
      const root = rootId ?? paint.bone;
      if (root === null) return false;
      const chain = ikChainFrom(paint.scene.tree, root);
      if (chain.length < 2) return false;
      return writeIk({ k: 'ik', chain, enabled: true });
    },
    clearIk: () => writeIk({ k: 'ik', chain: null }),
    toggleIk: async () => {
      if (paint.ik === null || paint.scene.current === null) return null;
      const ok = await writeIk({ k: 'ik', chain: paint.ik, enabled: !paint.ikOn });
      return ok ? !paint.ikOn : null;
    },
    ikSolve: (x, y) => {
      const proto = figProtoOf(paint);
      const chain = paint.ik;
      if (proto === null || chain === null || chain.length < 2) return null;
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
      const next = solvePoseTo(proto, paint.pose, chain, { x, y });
      paint.beginPose();
      paint.setPose(next);
      return next;
    },
  };
}