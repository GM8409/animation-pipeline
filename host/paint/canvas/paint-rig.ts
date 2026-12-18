// 骨树框：选中骨（含子树）在世界里的 OBB + 拖动预览。
// 常规情况：框朝向取子树根骨的静息角，各骨段端点投影进去取包围，再留 0.03 个素材单位的边。
// 单根直骨 / 一排水平骨链的 OBB 高度会退化成 0（只剩 pad），柄全叠成一条线不好抓：
// 这种过扁的框改成“骨树长轴就是矩形对角线”的细长矩形（短边 = 长边的 1/10），
// 框依然以原包围盒中心为中心，既保持控制高度又不把整条骨链框地画得过大。
import type { CanvasProto } from './paint-canvas-geom.ts';
import type { Obb } from './paint-canvas-rotate.ts';
import { boneScopeOf, rigTransformOf } from '../../../runtime/interpreters/fig-rig.ts';
import type { RigSim } from '../../../runtime/interpreters/fig-rig.ts';
import { DEG, framesOf } from '../../../runtime/interpreters/fig-frames.ts';

const PAD = 0.03;
/** 过扁骨树框的对角线矩形短/长比：1/10，保证 8 个柄在屏幕上有可抓的垂直间距。 */
const FLAT_RATIO = 0.1;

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
  const x0 = u0 - pad;
  const x1 = u1 + pad;
  const y0 = v0 - pad;
  const y1 = v1 + pad;
  const w = x1 - x0;
  const h = y1 - y0;
  const cu = (x0 + x1) / 2;
  const cv = (y0 + y1) / 2;
  const diagonal = Math.hypot(w, h);
  if (w > 0 && h >= 0 && h / w < FLAT_RATIO) {
    // 对角线 = 骨树加 pad 后的包围盒对角线；矩形两边按 FLAT_RATIO 定，框轴相对根骨转一个小角度。
    const long = diagonal / Math.sqrt(1 + FLAT_RATIO * FLAT_RATIO);
    const short = long * FLAT_RATIO;
    const tilt = Math.atan2(h, w) - Math.atan(FLAT_RATIO);
    const rot = frame.ang + (tilt / DEG);
    return {
      cx: u.x * cu + v.x * cv,
      cy: u.y * cu + v.y * cv,
      hw: long / 2,
      hh: short / 2,
      rot,
    };
  }
  return {
    cx: u.x * cu + v.x * cv,
    cy: u.y * cu + v.y * cv,
    hw: w / 2,
    hh: h / 2,
    rot: frame.ang,
  };
}

/** 拖动中的预览：与落盘同一个 runtime 变换，不另算一套。 */
export function rigPreviewOf(proto: CanvasProto, scope: readonly string[], sim: RigSim): CanvasProto {
  return rigTransformOf(proto, scope, sim);
}
