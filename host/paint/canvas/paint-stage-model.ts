// `PaintStage` 的入参类型（P2：从 `PaintStage.tsx` 的函数签名里搬出来）。
//
// 为什么单独一份：这组字段是"画布 + 右键面板"共用的同一批状态，组件本身只是分发。签名留在
// 函数里时 `check-size` 会把它算进函数体（80 行线一进门就顶死），也让人误以为"这一个组件
// 管着这么多事"。类型文件不占函数额度，也给了 `ComponentProps<typeof PaintStage>` 一个可读的来源。
import type { Box } from '../../../contract/types.ts';
import type { Part } from '../../../contract/fig-types.ts';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import type { BoneNode } from '../../../runtime/bones.ts';
import type { RigSim } from '../../../runtime/interpreters/fig-rig.ts';
import type { PaintAddMode, PaintEditSub } from './paint-points.ts';
import type { PaintCreateTool, CreateOptions, NewShapePart } from '../ops/paint-create.ts';
import type { CreateSource } from '../ops/paint-pending.ts';
import type { PaintWeightHandle } from '../hooks/usePaintWeight.ts';
import type { PaintRefHandle } from '../hooks/usePaintRef.ts';
import type { RotateEdit } from './paint-canvas-rotate.ts';
import type { ScaleEdit } from './paint-canvas-scale.ts';

export type PaintStageProps = {
  readonly found: { readonly proto: Prototype; readonly path: string } | null;
  /** 空画布主操作：新建一份空白素材（found 为 null 时的 EmptyState 按钮）。 */
  readonly onNewProto?: () => void;
  readonly width: number;
  readonly height: number;
  readonly bone: string | null;
  readonly selBones?: readonly string[];
  readonly part: string | null;
  readonly parts?: readonly string[];
  readonly skeleton: boolean;
  readonly edit?: boolean;
  readonly editSub?: PaintEditSub;
  readonly skeletonTab?: 'tree' | 'pose';
  readonly pose?: Readonly<Record<string, number>>;
  readonly weight?: PaintWeightHandle | null;
  readonly tree?: readonly BoneNode[];
  readonly ik?: readonly string[] | null;
  readonly ikOn?: boolean;
  readonly bindPick?: boolean;
  /** 绑定拾取态：'bone' 等点骨 / 'part' 等点实例；null = 没在拾取。 */
  readonly bindPickMode?: 'bone' | 'part' | null;
  readonly onBindBone?: (bone: string) => void;
  readonly onBindCancel?: () => void;
  readonly superPick?: boolean;
  readonly onSuperPick?: (on: boolean) => void;
  /** M3-04 迁入实例：拾取态（点画布上的一件搬进 `pull` 那层）。 */
  readonly pullMode?: boolean;
  readonly onPullPart?: (part: string) => void;
  readonly addMode?: PaintAddMode | null;
  readonly point?: number | null;
  readonly point2?: number | null;
  readonly edges?: readonly (readonly [number, number])[] | null;
  readonly faces?: readonly number[];
  readonly createTool: PaintCreateTool | null;
  readonly createOpts?: CreateOptions;
  readonly showGrid?: boolean;
  readonly showAxes?: boolean;
  /** ⑩ 实色预览：勾上全件满不透明；编辑态强制半透明，勾选框禁用。 */
  readonly solid?: boolean;
  readonly fitKey?: number;
  readonly focus?: { readonly box: Box; readonly key: number } | null;
  readonly finishKey?: number;
  readonly cancelKey?: number;
  readonly onPick: (bone: string | null, additive?: boolean) => void;
  readonly onBindPart?: (part: string) => void;
  readonly onPickPart: (part: string | null, additive?: boolean) => void;
  readonly onPickParts?: (parts: readonly string[], additive: boolean) => void;
  readonly onBox: (part: string, box: Box) => void;
  readonly onBoxes?: (boxes: readonly { readonly id: string; readonly box: Box }[]) => void;
  readonly onRotates?: (edits: readonly RotateEdit[]) => void;
  readonly onScales?: (edits: readonly ScaleEdit[]) => void;
  readonly onRigs?: (bones: readonly string[], sim: RigSim) => void;
  readonly onAng: (bone: string, ang: number) => void;
  readonly onPose: (bone: string, pose: Record<string, number>) => void;
  /** 姿态拖拽按下：一次拖拽记一步撤销（M0-02）。 */
  readonly onPoseBegin?: () => void;
  readonly onDraftPart: (part: NewShapePart, bone: string | null, source: CreateSource) => void;
  readonly onDraftBone?: (points: readonly (readonly [number, number])[]) => void;
  readonly onBoneDraft?: (count: number) => void;
  /** 落件 / 骨链收尾成功：宿主退掉创建工具。 */
  readonly onCreateDone?: () => void;
  /** 拖框太小被丢弃：工具保留，宿主给一句状态栏提示。 */
  readonly onCreateDiscard?: () => void;
  readonly onPickPoint?: (point: number | null) => void;
  readonly onPickSecond?: (point: number | null) => void;
  readonly onAddPoint?: (part: string, point: readonly [number, number]) => void;
  readonly onPoints?: (part: string, points: readonly (readonly [number, number])[]) => void;
  readonly onInsertPoint?: (part: string, a: number, b: number, point: readonly [number, number]) => void;
  readonly onPickEdge?: (edge: [number, number] | null, additive: boolean) => void;
  readonly onPickFace?: (face: number | null, additive: boolean) => void;
  readonly facePick?: string | null;
  readonly onPickFaceSplit?: (part: string, face: number) => void;
  readonly brushActive?: boolean;
  readonly onBrushStroke?: (points: readonly (readonly [number, number])[], done: boolean) => void;
  readonly eraseActive?: boolean;
  readonly onErase?: (point: { readonly x: number; readonly y: number }, done: boolean) => void;
  readonly fieldOn?: boolean;
  readonly fieldR?: number;
  readonly onFieldPoints?: (part: string, points: readonly (readonly [number, number])[]) => void;
  readonly previewPart?: Part | null;
  /** 方向键步长（M3-08）：右键面板里改，键位读的是这份。 */
  readonly step?: number;
  /** 画布把当前视图缩放回填到这里（屏幕 px → 素材单位）。 */
  readonly scaleRef?: { current: number };
  readonly onStep?: (next: number) => void;
  readonly onReorder?: (parts: readonly string[], where: 'top' | 'bottom') => Promise<boolean>;
  readonly onDuplicate?: (parts: readonly string[], mirror: boolean) => Promise<readonly string[]>;
  readonly onDeleteSelected?: () => void;
  /** 参考图（M3-09）：画布底图 + 定标点击。 */
  readonly refs?: PaintRefHandle | null;
};
