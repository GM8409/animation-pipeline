// 骨树框：选中骨（含子树）在世界里的 OBB + 拖动预览。口径与 draw 的 `rigBoxWorld` 一致：
// 框朝向取子树根骨的静息角，各骨段端点投影进去取包围，再留 0.03 个素材单位的边。
import type { CanvasProto } from './paint-canvas-geom.ts';
import type { Obb } from './paint-canvas-rotate.ts';
import { boneScopeOf, rigTransformOf } from '../../../runtime/interpreters/fig-rig.ts';
import type { RigSim } from '../../../runtime/interpreters/fig-rig.ts';
import { DEG, framesOf } from '../../../runtime/interpreters/fig-frames.ts';

const PAD = 0.03;

/** 子树 id（与 runtime 同一口径）：画框与命中都用它，别在画布再推一遍后代。 */
export function rigScopeOf(proto: CanvasProto, selBones: readonly string[]): readonly string[] {
  return selBones.length === 0 ? [] : boneScopeOf(proto, selBones);
}

/** 骨树 OBB：根骨定朝向，段端点投影取包围。没有根（空选择）返回 null。 */
export function rigObbOf(proto: CanvasProto, scope: readonly string[]): Obb | null {
  if (scope.length === 0) return null;
  const root = proto.bones.find((bone) => scope.includes(bone.id) && (bone.parent === null || !scope.includes(bone.parent)));
  if (root === undefined) return null;
  const rest = framesOf(proto, undefined);
  const frame = rest.get(root.id);
  if (frame === undefined) return null;
  const unit = proto.unit ?? 1;
  const rad = frame.ang * DEG;
  const u = { x: Math.cos(rad), y: Math.sin(rad) };
  const v = { x: -Math.sin(rad), y: Math.cos(rad) };
  let u0 = Infinity;
  let u1 = -Infinity;
  let v0 = Infinity;
  let v1 = -Infinity;
  for (const id of scope) {
    const q = rest.get(id);
    if (q === undefined) continue;
    const a = q.ang * DEG;
    const len = (proto.bones.find((bone) => bone.id === id)?.len ?? 0) * unit;
    for (const [x, y] of [[q.x, q.y], [q.x + Math.cos(a) * len, q.y + Math.sin(a) * len]] as const) {
      const su = x * u.x + y * u.y;
      const sv = x * v.x + y * v.y;
      u0 = Math.min(u0, su);
      u1 = Math.max(u1, su);
      v0 = Math.min(v0, sv);
      v1 = Math.max(v1, sv);
    }
  }
  if (!Number.isFinite(u0)) return null;
  const pad = PAD * unit;
  const cu = (u0 + u1) / 2;
  const cv = (v0 + v1) / 2;
  return {
    cx: u.x * cu + v.x * cv,
    cy: u.y * cu + v.y * cv,
    hw: (u1 - u0) / 2 + pad,
    hh: (v1 - v0) / 2 + pad,
    rot: frame.ang,
  };
}

/** 拖动中的预览：与落盘同一个 runtime 变换，不另算一套。 */
export function rigPreviewOf(proto: CanvasProto, scope: readonly string[], sim: RigSim): CanvasProto {
  return rigTransformOf(proto, scope, sim);
}
