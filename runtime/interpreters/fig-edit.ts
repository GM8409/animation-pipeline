// 绘画台对素材的所有编辑（`BoneEdit`）：结构 / 绑定 / 骨树变换 / 图层 / 部件形。
//
// 只放类型，不放实现；解释器 `fig.ts` 按这个联合分派到各 interpreter。
import type { LayerEdit } from './layers.ts';
import type { RigSim } from './fig-rig.ts';
import type { PartEdit } from './fig-part.ts';
import type { OrderEdit } from './fig-order.ts';
import type { GroupEdit } from './fig-group.ts';
import type { AreaEdit } from './fig-area.ts';
import type { Pose } from './fig-frames.ts';

/** 改骨长 / 加子骨 / 换父骨 / 拖末端：四条都是"结构"，落 proto.json，不落 clip。 */
export type BoneEdit =
  | { readonly k: 'len'; readonly bone: string; readonly len: number }
  | { readonly k: 'add'; readonly parent: string; readonly len?: number }
  /**
   * 一次建一整条骨链（draw `createBoneChain`）：点是**原型局部**折点，首点起点、
   * 后续每段成为上一段的子骨；整条链一次校验、一次落盘，避免写一半。
   */
  | { readonly k: 'chain'; readonly points: readonly (readonly [number, number])[] }
  | { readonly k: 'parent'; readonly bone: string; readonly parent: string | null }
  /**
   * 拖末端（B8d3，draw 的 `test_drag_bone_end_changes_length_and_undo`）：
   * `worldAng` 是**画布上看到的**世界角（含当前姿态），`pose` 是此刻该实例的姿态增量——
   * 结构存的是静息角，所以这里把姿态那一段减掉再落盘，免得"带着 pose 拖一次，静息角就被写歪"。
   */
  | { readonly k: 'end'; readonly bone: string; readonly worldAng: number; readonly len: number; readonly pose?: Pose }
  /**
   * 拖骨起点（draw 的 `dragBoneOrigin`，编辑·骨）：根骨改静息位置；子骨把父骨末端拖到
   * `(wx, wy)` 并把本骨起点贴回父骨新末端。只动骨架，已绑定实例世界几何保持。
   */
  | { readonly k: 'origin'; readonly bone: string; readonly wx: number; readonly wy: number }
  /**
   * 删骨（B8d4，draw 的 `deleteBone`）：有子骨时**抛**，理由写在 `deleteBoneOf` 里；
   * 骨上的部件由它解绑成无骨（几何保持）。绑定是原型事实（`part.bone`），所以删骨是
   * **一份文件**的编辑——剪辑侧只剩"清掉指向这根骨的姿态轨道"，那是调用方的事。
   */
  | { readonly k: 'delete'; readonly bone: string }
  /**
   * 绑 / 解绑部件（2026-12-12，draw 的 `shape.binds` 的对象态绑定）：`bone` 为 null = 整件解绑。
   * 几何**一格不动**：首次绑定换基准帧时把 box 从旧静息局部换算到新骨的静息局部、朝向差额记进
   * `part.rot`；已有关系再绑同链骨只追加 `binds`（跨分支拒绝），基准骨与世界几何不变。
   *
   * 这是**素材**的编辑：写 `proto.json`，剪辑侧不参与、也读不到。
   */
  | { readonly k: 'bone'; readonly part: string; readonly bone: string | null }
  /**
   * 批量绑 / 解绑（对象多选）：一次 `boneAll`，逐块 `bindPartOf`，任何一块失败整批不写。
   * 已绑骨沿用基准帧，同链新骨追加关系（跨分支整批拒绝），不改世界几何与已有权重。
   */
  | { readonly k: 'boneAll'; readonly parts: readonly string[]; readonly bone: string | null }
  /**
   * 多骨绑定（对象态同时选中实例与一条骨链）：`bones` 必须互为祖先/后代，混入无关骨整批抛；
   * 基准骨不换（已绑的骨在链里就沿用），已有 `wts` 一个数不动、只追加 `binds`（draw 的 `bindShape`）。
   */
  | { readonly k: 'bones'; readonly parts: readonly string[]; readonly bones: readonly string[] }
  /**
   * 解绑（draw `unbindSelection`）：`bones` 非空时只断这些骨；空数组才整件解绑。
   * 只摘关系（`binds` / `wts`），不动基准骨与几何；没有选中骨时走 `boneAll(null)` 的整件解绑。
   */
  | { readonly k: 'unbind'; readonly parts: readonly string[]; readonly bones: readonly string[] }
  /** 对象态骨树变换：`bones` 是选中骨（runtime 会展开子树），`sim` 是绕点的一次相似变换。 */
  | { readonly k: 'rig'; readonly bones: readonly string[]; readonly sim: RigSim }
  /**
   * 对象态删除选择集（draw 的 `selection.delete`）：部件直接删，骨按整棵子树删，
   * 被删骨上的绑定与权重一并摘掉。整批一次编辑 / 一次撤销。
   */
  | { readonly k: 'selectionDelete'; readonly parts: readonly string[]; readonly bones: readonly string[] }
  /**
   * 加一根根骨（F6，draw 的 `#skAddRoot`）：`bones: []` 是合法态，但"显式创建第一根骨"这条路
   * 之前没有入口——删光骨之后这份素材就永远是空骨架。
   */
  | { readonly k: 'root' }
  /**
   * 改静息角 / 骨名（F7，draw 的 `#skAng` 与 `boneNameInp`）。
   * `ang` 是**静息**相对角，不是姿态：坞里的 `deg` 读 `pose:<骨>`，两件事。`name: null` = 删名。
   */
  | { readonly k: 'ang'; readonly bone: string; readonly ang: number }
  | { readonly k: 'name'; readonly bone: string; readonly name: string | null }
  /** 范围归点半径（draw 的 `bone.wtR`）：0 = 不参与范围归点。 */
  | { readonly k: 'wtR'; readonly bone: string; readonly wtR: number }
  /** IK 链（draw `setIkChain` / `clearIkChain` / `toggleIk`）：`chain: null` = 取消 IK；写素材骨架。 */
  | { readonly k: 'ik'; readonly chain: readonly string[] | null; readonly enabled?: boolean }
  /** 一批骨统一写范围半径（draw 的「骨架共同能力」·影响半径，多值一次落盘）。 */
  | { readonly k: 'wtRAll'; readonly bones: readonly string[]; readonly wtR: number }
  /** 一批骨挂到同一父下（F7，draw 的 `reparentChildren`）：整批校验，一根被拒整批不落。 */
  | { readonly k: 'parentAll'; readonly bones: readonly string[]; readonly parent: string | null }
  /** 图层增删 / 排序 / 显隐 / 锁定 / 改名，以及把部件移入另一层。 */
  | LayerEdit
  /** 对象态层内重排 / 复制 / 镜像复制（draw 的右键菜单那一组）。 */
  | OrderEdit
  /** 对象态组合 / 解组（draw 的 `groupSelection` / `ungroupSelection`）。 */
  | GroupEdit
  /** 对象态合并 / 外裁剪 / 内裁剪 / 求并（draw 的 `mergeSelectedShapes` / `trimSelection` 等）。 */
  | AreaEdit
  /**
   * 改部件"形"（B8h/B8k，draw 对象态的 `shape` 面板与编辑态拖点）：
   * 盒 `box` 是**骨局部**坐标，`w/h` 必须为正（退化成线的盒子量出来是 0，看着像部件消失）；
   * `radius` 只对"矩形 + 圆角"的画法有意义；`points` 是显式点集的同数量替换，`box` 由它重算。
   * 三支都落在 `Part` 上，实现在 `fig-part.ts`。
   */
  | PartEdit;
