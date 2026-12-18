// B8b · fig 的骨链解算（从 fig.ts 切出来的一块，不是新的一层）
//
// 为什么单独成文件：fig.ts 顶到 400 行硬线，而"骨链怎么算"与"部件怎么画"本来就可以分开读。
// 文件仍在 `runtime/interpreters/` 下——`check-layers` 的引擎私有区认的是这个前缀，
// 切文件不等于把 fig 形状漏给渲染器。
import type { FigProto, Part } from '../../contract/schema/fig.ts';
import { shapePointsOf } from './fig-shape.ts';

export const DEG = Math.PI / 180;

/** 姿态：`{ 骨id: 增量度 }`；没给就是静息姿态。与 draw 的 `state.pose` 同形（增量、度、不改骨的结构）。 */
export type Pose = Readonly<Record<string, number>> | undefined;

/** 一根骨在世界里的位置与朝向（度）。矩阵只是这里的中间表示，不进契约（H1-1）。 */
export interface Frame {
  readonly x: number;
  readonly y: number;
  readonly ang: number;
}

/**
 * 角度夹到 `limit` 区间（draw 的 `limit`，`test_rig.js` 的 'limit' 三条）。
 * 夹的是**姿态增量**：`limit:[0,30]` 表示"这根骨只能从静息角往正方向 0–30°"。
 */
function clampDeg(bone: FigProto['bones'][number], deg: number): number {
  if (bone.limit === undefined) return deg;
  const [lo, hi] = bone.limit;
  return Math.min(Math.max(deg, lo), hi);
}

/**
 * 骨链变换：静息角 + 姿态增量，沿父链累积。
 *
 * `bone.x/y` 是**相对父骨的偏移**（原型单位；根骨的父是世界原点，所以根骨的 x/y 就是世界坐标），
 * `bone.ang` 是相对父骨的角度。子骨的世界位置 = 父的世界位置 + R(父当前角) · (bone.x, bone.y)。
 * 这就是 draw 的 `solve`（`apps/paint/src/lib/rig.js` 的 `x: px + b.x*cs - b.y*sn`）：
 * 偏移只在父的坐标系里存一份，父骨转多少它就跟着转多少，不用改任何子骨的数。
 *
 * 2026-12-12 更正：B8a 曾把 x/y 定为"静息绝对坐标"，理由是"draw 存绝对、换父只改层级"。
 * 那是读错——draw 的换父同样重算这一根骨的局部偏移（`rig/bone.js` 的 `reparentBone`），
 * 而 `test_rig.js` 的 `edit2`（父角 90°、子骨 x:1、拖到世界 (0,3) 断言 len===2）只有
 * "x 是局部偏移"才成立。照绝对坐标算会把区间差再转一次父角，父角非 0 时子骨被多转。
 *
 * 父不在表里说明 schema 的"父先出现"被绕过了；这里直接抛，不静默当根骨。
 */
export function framesOf(proto: FigProto, pose: Pose): Map<string, Frame> {
  const unit = proto.unit ?? 1;
  const frames = new Map<string, Frame>();

  for (const bone of proto.bones) {
    const parent = bone.parent === null ? undefined : frames.get(bone.parent);
    if (bone.parent !== null && parent === undefined) {
      throw new Error(`骨 "${bone.id}" 的父 "${bone.parent}" 不在它前面：骨必须按根到叶的顺序写`);
    }

    const baseAng = parent?.ang ?? 0;
    const cos = Math.cos(baseAng * DEG);
    const sin = Math.sin(baseAng * DEG);
    // 父局部偏移（原型单位）。乘 unit 是因为这里要直接产出世界量给画布。
    const dx = bone.x * unit;
    const dy = bone.y * unit;
    const swing = clampDeg(bone, pose?.[bone.id] ?? 0);

    frames.set(bone.id, {
      x: (parent?.x ?? 0) + dx * cos - dy * sin,
      y: (parent?.y ?? 0) + dx * sin + dy * cos,
      ang: baseAng + bone.ang + swing,
    });
  }
  return frames;
}

/** 没挂骨的部件用零点帧：它直接落在实例局部坐标里（draw 的"无 binds shape"）。 */
export const IDENTITY_FRAME: Frame = { x: 0, y: 0, ang: 0 };

/** 旧「基准骨帧」查询：仅保留给历史辅助 / 测试读取骨静息帧；渲染与几何不再经过它。 */
export function frameOfPart(frames: ReadonlyMap<string, Frame>, part: Part): Frame {
  if (part.bone === undefined) return IDENTITY_FRAME;
  const frame = frames.get(part.bone);
  if (frame === undefined) throw new Error(`部件 "${part.id}" 挂的骨 "${part.bone}" 不存在`);
  return frame;
}

// 世界位移 → 静息原型空间位移：只除 `unit`。几何不再存在骨局部坐标系里，
// 对象态拖动/微移不需要按骨朝向逆旋转（2026-12-18 绑定脱钩；原 localDeltaOf 已删）。

// 这里曾有一个 `frameInScope(frames, rest, part, binds)`：实例声明 `binds` 时，
// 没绑的部件退回**静息帧**（画在它该在的地方，只是不跟姿态）。
//
// 2026-12-12 撤掉（用户第 4 次讲职责线）：绑定是**素材**的事实（`part.bone`，draw 的
// `shape.binds` 其实是 shape 自己的字段），剪辑侧不该出现骨名。于是"这个部件跟不跟姿态"
// 没有一个实例级的开关——部件挂在哪根骨，就跟着那根骨的姿态（`part.bone` 空 = 不跟，
// 按实例局部画，等同 draw 的 `binds: null`）。`framesOf` 永远用全部姿态算，
// "只给 upper 摆姿态"时 fore 照样被父骨带走——draw 的 `solve` 也是这样。
/** 部件自转的支点（骨局部）；没有显式 `pivot` 就退回盒中心（schema 的缺省语义）。 */
export function pivotOf(part: Part): [number, number] {
  if (part.pivot !== undefined) return [part.pivot[0], part.pivot[1]];
  return [part.box.x + part.box.w / 2, part.box.y + part.box.h / 2];
}

/** 部件几何的局部点集：几何实例用点集（含 box+radius 展开），其余画法用盒四角。 */
export function cornersOf(part: Part, frame: Frame, unit: number): [number, number][] {
  const raw: [number, number][] = shapePointsOf(part).map(([px, py]) => [px, py]);
  // 部件自转（draw 的 `shape.rot`）：`drawFig` 是"骨帧 → 缩放 → 绕支点转"，
  // 这里必须照同一个顺序把角点先转过去，否则量出来的盒子和画出来的形状对不上。
  const rad = (part.rot ?? 0) * DEG;
  const local =
    rad === 0
      ? raw
      : (() => {
          const [cx, cy] = pivotOf(part);
          const cos = Math.cos(rad);
          const sin = Math.sin(rad);
          return raw.map(([px, py]): [number, number] => [
            cx + (px - cx) * cos - (py - cy) * sin,
            cy + (px - cx) * sin + (py - cy) * cos,
          ]);
        })();
  const cos = Math.cos(frame.ang * DEG);
  const sin = Math.sin(frame.ang * DEG);
  return local.map(([lx, ly]) => {
    const px = lx * unit;
    const py = ly * unit;
    return [frame.x + px * cos - py * sin, frame.y + px * sin + py * cos];
  });
}
