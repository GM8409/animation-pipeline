// 骨架面板的入参形状与纯判定：`BonePanel` 只负责摆块，"选中了几根 / 有没有 pose 行为"在这里算。
//
// 类型里不带 `= 默认值`：默认值（`diag = null`）留在分发处，避免两处默认。
import type { Clip } from '../../../contract/schema/clip.ts';
import type { BehaviorPatch } from '../../app/patch.ts';
import type { BoneEdit, BoneNode } from '../../../runtime/bones.ts';
import type { BoneRef } from '../session.ts';
import type { PartRow } from './PartBinds.tsx';
import type { PaintWeightHandle } from '../hooks/usePaintWeight.ts';

export interface BonePanelProps {
  readonly clip: Clip | null;
  readonly bone: string;
  readonly onEdit: (clipId: string, bid: string, patch: BehaviorPatch) => void;
  readonly status?: string;
  readonly path: string | null;
  readonly len: number | null;
  /** 静息角（原型里的 `ang`，相对父骨；F7 的 `#skAng`）。与姿态 `deg` 是两个概念。 */
  readonly restAng?: number | null;
  /** 骨名（`name` 可空；F7 抄 draw 的 `boneNameInp`）。`id` 永远不变。 */
  readonly name?: string | null;
  readonly parent?: { readonly parent: string | null; readonly options: readonly string[] };
  readonly onBone?: (path: string, change: BoneEdit) => void;
  readonly onDeleteBone?: (path: string, bone: string) => void;
  /** 这份素材的部件与各自的骨（`bone` 空 = 没绑）。绑定是素材事实，写在 proto.json。 */
  readonly parts?: readonly PartRow[];
  /** 绑 / 解绑：`bone` 为 null = 解绑；几何保持不动（draw 的 bind 不改变外观）。 */
  readonly onBindPart?: (path: string, part: string, bone: string | null) => void;
  /** 按骨解绑：只断当前这一件 × 这一根骨。 */
  readonly onUnbindBone?: (path: string, part: string, bone: string) => void;
  /** 选中的骨（可多选，Shift 点骨）：多于一根时换成"批量换父"面（F7）。 */
  readonly picked?: readonly BoneRef[];
  /** 这份素材的整棵树：批量换父的候选从它里面剪（自己与后代不许当父）。 */
  readonly nodes?: readonly BoneNode[];
  /** 复位姿态（F7，draw 的 `#skPoseReset`）：删掉这一段全部 `pose:<骨>` 块。 */
  readonly onClearPose?: () => void;
  /** 加子骨 / 删骨的可做性与原因；绘画台读状态策略，剪辑页可不传。 */
  readonly addChildAction?: { readonly enabled: boolean; readonly reason: string };
  readonly deleteBoneAction?: { readonly enabled: boolean; readonly reason: string };
  /** 只读诊断一行（骨 id · 绑定零件数 · 点数），draw 的 `#boneDiag`。不新增写接口。 */
  readonly diag?: string | null;
  /** 骨架结构「权重」分区：会话句柄与当前骨半径（draw `#skWeightSect`）。 */
  readonly weight?: PaintWeightHandle;
  readonly wtR?: number;
  readonly onBoneLive?: (path: string, change: BoneEdit, session: string) => void;
  readonly onBoneLiveEnd?: () => void;
}

/** `pose:<骨>` 的动作名（deg 块与"没有行为"提示都用它）。 */
export const poseActionOf = (bone: string): string => `pose:${bone}`;

/** 从这段 clip 里找出当前骨的 `pose:<骨>` 行为；素材侧（clip === null）找不到。 */
export const poseBehaviorOf = (
  clip: Clip | null,
  bone: string,
): Clip['behaviors'][number] | undefined => clip?.behaviors.find((item) => item.action === poseActionOf(bone));

/** deg：行为没挂上按 0 算（非受控输入读得出 0，不是空）。 */
export const degOf = (behavior: Clip['behaviors'][number] | undefined): number =>
  behavior === undefined ? 0 : Number((behavior.params as { deg?: number }).deg ?? 0);

/** 多选（多于一根）：整面板换成批量换父面。 */
export const manyOf = (picked?: readonly BoneRef[]): boolean => (picked?.length ?? 0) > 1;
