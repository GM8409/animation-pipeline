// B8b · fig 的骨链解算（从 fig.ts 切出来的一块，不是新的一层）
//
// 为什么单独成文件：fig.ts 顶到 400 行硬线，而"骨链怎么算"与"部件怎么画"本来就可以分开读。
// 文件仍在 `runtime/interpreters/` 下——`check-layers` 的引擎私有区认的是这个前缀，
// 切文件不等于把 fig 形状漏给渲染器。
import type { FigProto, Part } from '../../contract/schema/fig.ts';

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

/** 部件 → 它该用的帧。挂骨就必须有那根骨；没挂就是零点帧。 */
export function frameOfPart(frames: Map<string, Frame>, part: Part): Frame {
  if (part.bone === undefined) return IDENTITY_FRAME;
  const frame = frames.get(part.bone);
  if (frame === undefined) throw new Error(`部件 "${part.id}" 挂的骨 "${part.bone}" 不存在`);
  return frame;
}

/**
 * 带**绑定作用域**的取帧：实例声明了 `binds`（draw 的 `shape.binds`）时，
 * 只有绑上的骨对它起作用；没绑的部件退回**静息帧**（姿态全 0 时的骨位置）——
 * 也就是 `test_pose_deforms_bound_instance_and_unbind_restores` 的"解绑回原样"：
 * 几何停在它该在的地方，只是不再跟姿态。
 *
 * 为什么不是零点帧：`part.box` 是**骨局部**坐标，静息帧里还带着骨自身的偏移和朝向；
 * 退回零点会把部件挪到实例原点，看起来像"解绑把东西甩飞了"。
 * 真无骨（`part.bone` 空）才用零点帧——那时没有静息帧可用。
 *
 * 注意 `binds` **不参与骨链解算**：`framesOf` 永远用全部姿态算，所以
 * "只绑 fore、只给 upper 摆姿态"时 fore 照样被父带走——draw 的 `solve` 也是这样。
 *
 * 两把锁要分清（2026-12-12 记）：`part.bone` 管"这块几何挂在哪根骨上"（实例不可改，属原型），
 * `binds` 管"这个实例受哪几根骨的姿态影响"。`binds` 里没有的骨，部件停在它的静息帧——
 * 这是 draw `binds:null` 的对应物（静态副本），不是"从属关系"。
 *
 * 2026-12-12 更正：上面这段曾补过半句"所以绑定时要覆盖实例全部部件用到的骨，只绑一根会让
 * 其余部件原地冻结"。那是把部件当成了独立的绑定单位、替用户编了一个"两部件实例"的需求。
 * 程序化实例是**无点刚体**：`binds` 写在实例上，受几根骨就是几根骨的刚体变换（draw 的
 * `weightsAreRigid` / `rigidWeights`）。只绑一根就只跟这一根、其余停在静息帧——这是语义，
 * 不是缺陷；要不要多绑由用户点，不由编辑器猜。
 *
 * `binds === undefined` = 不设作用域（原型自身量尺寸 / 旧调用），全按 `part.bone`。
 */
export function frameInScope(
  frames: Map<string, Frame>,
  rest: Map<string, Frame> | null,
  part: Part,
  binds?: readonly string[],
): Frame {
  if (binds === undefined) return frameOfPart(frames, part);
  if (part.bone === undefined) return IDENTITY_FRAME;
  if (!binds.includes(part.bone)) {
    const still = rest?.get(part.bone);
    return still ?? frameOfPart(frames, part);
  }
  return frameOfPart(frames, part);
}
