// 骨架面板的入参形状与纯判定：`BonePanel` 只负责摆块，"选中了几根"在这里算。
//
// 2026-12-18 洗牌：旧剪辑区 `pose:<骨>` 行为块已移除；绘画台骨架坞只保留素材事实
// （骨身份 / 骨长 / 换父 / 删骨 / 部件绑定 / 权重），不再读写 clip。
import type { BoneEdit, BoneNode } from '../../../runtime/bones.ts';
import type { BoneRef } from '../session.ts';
import type { PartRow } from './PartBinds.tsx';
import type { PaintWeightHandle } from '../hooks/usePaintWeight.ts';

export interface BonePanelProps {
  readonly bone: string;
  readonly path: string | null;
  readonly len: number | null;
  /** 静息角（原型里的 `ang`，相对父骨；F7 的 `#skAng`）。 */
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

/** 多选（多于一根）：整面板换成批量换父面。 */
export const manyOf = (picked?: readonly BoneRef[]): boolean => (picked?.length ?? 0) > 1;