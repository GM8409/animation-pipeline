// 对象态骨树变换（draw 的 `beginRigMove` / `startRigDrag` + `bakeRigSimilarity`）
//
// draw 的口径（`apps/paint/src/rig/bone.js:319`）：把**选中骨所属的整棵子树**的静息世界
// 位置按一次相似变换（平移 / 绕点缩放 / 绕点旋转）搬走，再按"父世界帧"换算回局部字段。
// 未选中的兄弟骨一根不动；选中骨的子骨因为 `x/y` 是相对父的偏移，天然跟着走。
//
// 平移只改 `x/y`、旋转只改 `ang`、缩放同时改 `len` 与 `wtR`——与 draw 的 `bakeRigSimilarity`
// 一致（`wtR *= scale`），不是"整体乘一个矩阵"就完事。
import type { FigProto } from '../../contract/schema/fig.ts';
import { DEG, framesOf } from './fig-frames.ts';
import type { Frame } from './fig-frames.ts';

/** 一次骨树变换：绕 `origin` 缩放 `scale`、旋转 `angle`（度），再平移 `dx/dy`（世界单位）。 */
export interface RigSim {
  readonly origin: readonly [number, number];
  readonly dx: number;
  readonly dy: number;
  readonly scale: number;
  readonly angle: number;
}

const round4 = (value: number): number => Math.round(value * 1e4) / 1e4;

/** 选中骨 + 其全部后代（draw 的 `selectedBoneTreeIds`）；返回按原型树序排好的 id。 */
export function boneScopeOf(proto: FigProto, boneIds: readonly string[]): readonly string[] {
  const keep = new Set(boneIds);
  // bones 保证父先出现：一趟就能把子树收全。
  for (const bone of proto.bones) {
    if (bone.parent !== null && keep.has(bone.parent)) keep.add(bone.id);
  }
  return proto.bones.filter((bone) => keep.has(bone.id)).map((bone) => bone.id);
}

/** 骨树变换：只动选中子树，几何基准帧与权重表都不碰（骨结构变了，素材自己的事实没变）。 */
export function rigTransformOf(proto: FigProto, boneIds: readonly string[], sim: RigSim): FigProto {
  const unit = proto.unit ?? 1;
  const scope = new Set(boneScopeOf(proto, boneIds));
  if (scope.size === 0) return proto;
  const rest = framesOf(proto, undefined);
  const mapped = new Map<string, Frame>();
  const [ox, oy] = sim.origin;
  const rad = sim.angle * DEG;
  const cs = Math.cos(rad);
  const sn = Math.sin(rad);
  const map = (x: number, y: number): readonly [number, number] => {
    const dx = x - ox;
    const dy = y - oy;
    return [ox + (dx * cs - dy * sn) * sim.scale + sim.dx, oy + (dx * sn + dy * cs) * sim.scale + sim.dy];
  };
  const bones = proto.bones.map((bone) => {
    if (!scope.has(bone.id)) return bone;
    const q = rest.get(bone.id);
    if (q === undefined) throw new Error(`骨 "${bone.id}" 没有静息帧`);
    const a = q.ang * DEG;
    const tipX = q.x + Math.cos(a) * bone.len * unit;
    const tipY = q.y + Math.sin(a) * bone.len * unit;
    const [x, y] = map(q.x, q.y);
    const [ex, ey] = map(tipX, tipY);
    const worldAng = q.ang + sim.angle;
    const parent: Frame =
      bone.parent === null
        ? { x: 0, y: 0, ang: 0 }
        : (mapped.get(bone.parent) ?? rest.get(bone.parent) ?? { x: 0, y: 0, ang: 0 });
    const pa = parent.ang * DEG;
    const dx = x - parent.x;
    const dy = y - parent.y;
    mapped.set(bone.id, { x, y, ang: worldAng });
    return {
      ...bone,
      x: round4((dx * Math.cos(pa) + dy * Math.sin(pa)) / unit),
      y: round4((-dx * Math.sin(pa) + dy * Math.cos(pa)) / unit),
      ang: round4(worldAng - parent.ang),
      len: round4(Math.hypot(ex - x, ey - y) / unit),
      ...(bone.wtR !== undefined && bone.wtR > 0 ? { wtR: round4(bone.wtR * sim.scale) } : {}),
    };
  });
  return { ...proto, bones };
}
