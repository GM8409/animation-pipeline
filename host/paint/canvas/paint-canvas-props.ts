// 画布 props 的形状：从 `PaintCanvas.tsx` 拆出来只为压 400 行硬线。
//
// 台面上只放 fig 素材（`Extract` 而不是 import `FigProto`：引擎私有类型不进 host）。
import type { Box } from '../../../contract/types.ts';
import type { CanvasProto } from './paint-canvas-geom.ts';
import type { Part } from '../../../contract/fig-types.ts';
import type { PaintAddMode, PaintEditSub } from './paint-points.ts';
import type { CreateOptions, NewShapePart, PaintCreateTool } from '../ops/paint-create.ts';
import type { CreateSource } from '../ops/paint-pending.ts';
import type { BoneNode } from '../../../runtime/bones.ts';
import type { BoneEdit } from '../../../runtime/bones.ts';
import type { PaintWeightHandle } from '../hooks/usePaintWeight.ts';
import type { RotateEdit } from './paint-canvas-rotate.ts';
import type { ScaleEdit } from './paint-canvas-scale.ts';
import type { RigSim } from '../../../runtime/interpreters/fig-rig.ts';
import type { PaintRefView } from './paint-ref-types.ts';
import type { CanvasViewSnapshot } from '../ops/paint-ref-texture.ts';

type FigProto = CanvasProto;

export interface PaintCanvasProps {
  readonly proto: FigProto;
  /** 这份素材的路径：换素材时它是唯一稳定的身份（`proto` 本身没有 id，`kind` 也不区分素材）。 */
  readonly sceneKey?: string;
  readonly width: number;
  /** 画布每帧回填的视角快照（参考图抠纹理用）。 */
  readonly sharedViewRef?: { current: CanvasViewSnapshot | null };
  /** 当前视图缩放回填（M3-08 方向键：1px 步长是屏幕像素，要除以它）。 */
  readonly scaleRef?: { current: number };
  readonly height: number;
  readonly bone: string | null;
  /** 骨多选整组（含 active）：骨链叠层把每根都点亮（draw 的多骨选择观感）。 */
  readonly selBones?: readonly string[];
  readonly part: string | null;
  /** 对象态多选的整组（含 active）；只用于画每块的细框与整组框。 */
  readonly parts?: readonly string[];
  readonly showBones: boolean;
  /** 对象态：骨和部件同屏，骨树框 / 部件框都要画（与骨架态共用 `showBones` 的那一支）。 */
  readonly objectMode?: boolean;
  readonly boneEdit?: boolean;
  /** 归点笔刷会话；只在编辑 · 骨架传，空 = 这一页没有点权重入口。 */
  readonly weight?: PaintWeightHandle | null;
  /** 骨架树：归点层用它取骨色与 `wtR`。 */
  readonly tree?: readonly BoneNode[];
  /** 骨架姿态：拖关节只改临时 pose，不写静息角。 */
  readonly poseMode?: boolean;
  readonly pose?: Readonly<Record<string, number>>;
  /** IK 链（骨 id，从根到末端）；只在姿态拖链末端时解算。 */
  readonly ik?: readonly string[] | null;
  readonly ikOn?: boolean;
  /** 对象态绑定拾取：点骨把选中部件挂上去。 */
  readonly bindPick?: boolean;
  /** 对象态超级选择：部件压暗成底图，点击穿透取最底层；Esc / 右键退出。 */
  readonly superPick?: boolean;
  readonly onSuperPick?: (on: boolean) => void;
  /** M3-04 迁入实例：点画布上的一件（组合按整组）搬进目标层。 */
  readonly pullMode?: boolean;
  readonly onPullPart?: (part: string) => void;
  /** 编辑态：只对**选中部件**的显式点集给点把手；点一下选中、拖动预览，抬手落一次盘。 */
  readonly edit?: boolean;
  /** 编辑子态：点 / 边 / 面（draw 的编辑态是三选一的指针）。 */
  readonly editSub?: PaintEditSub;
  /** 加点工具：非空时左键 = 加点（面内 / 边中点 / 边自由点），不做选择。 */
  readonly addMode?: PaintAddMode | null;
  readonly point?: number | null;
  /** 按住 Shift 点中的第二个点（连接两点用）；与 `point` 一起高亮。 */
  readonly point2?: number | null;
  /** 编辑态多选点全集（框选可超两点；`point` / `point2` 仍取前两个给旧按钮）。 */
  readonly points?: readonly number[];
  /** 选中的边（可多条，闭合环 → 挖洞）与面（可多条，Shift 加减选）。 */
  readonly edges?: readonly (readonly [number, number])[] | null;
  readonly faces?: readonly number[];
  /** 创建几何：矩形 / 圆形拖框；线 / 多边形逐点点击。 */
  readonly createTool: PaintCreateTool | null;
  readonly createOpts?: CreateOptions;
  /** 待定实例的 id：创建态给它画真实几何顶点（落件后 / 调圆角·形状·插值点重建期间）；null = 没有待定件。 */
  readonly pendingId?: string | null;
  /** 显示 / 视图：网格与坐标轴是"人此刻怎么看"，只活在这一层。 */
  readonly showGrid?: boolean;
  readonly showAxes?: boolean;
  /** ⑩ 实色预览：勾上全部实例满不透明（编辑态同样生效）。 */
  readonly solid?: boolean;
  /** 其他图层（view 坞）：false 时只画当前图层；缺省 = 显示。 */
  readonly showOthers?: boolean;
  /** 当前会话层 id；与 showOthers 一起决定过滤。 */
  readonly layer?: string | null;
  /** 加一 = 把画布打回"适配素材"（顶栏的「适配」）。 */
  readonly fitKey?: number;
  /** M3-01 视角锚定：给一个世界盒 + 一个递增 key，画布把视图 fit 到这块（层包围盒）。 */
  readonly focus?: { readonly box: Box; readonly key: number } | null;
  readonly onPick: (bone: string | null, additive?: boolean) => void;
  readonly onBindPart?: (part: string) => void;
  /** 绑定拾取态：'bone' 等点骨 / 'part' 等点实例。 */
  readonly bindPickMode?: 'bone' | 'part' | 'relChild' | 'relParent' | null;
  readonly onBindBone?: (bone: string) => void;
  readonly onBindCancel?: () => void;
  readonly onAng: (bone: string, ang: number) => void;
  /** 编辑·骨直接拖骨端 / 起点：走带世界保持补偿的骨结构编辑。 */
  readonly onBoneEdit?: (bone: string, change: BoneEdit) => void;
  /** 当前素材有未提交的编辑草稿（切出编辑时用于决定是否保留编辑视角；draw 的 editResumeViews 口径）。 */
  readonly draftHeld?: boolean;
  readonly onPose: (bone: string, pose: Record<string, number>) => void;
  /** 姿态拖拽按下：一次拖拽只记一步撤销（M0-02，draw 的骨架平面栈）。 */
  readonly onPoseBegin?: () => void;
  /** 对象态点中一块部件（点空白 = null）；`additive` = Shift 加减选。 */
  readonly onPickPart: (part: string | null, additive?: boolean) => void;
  /** 框选抬手：整组 id 与是否追加（Shift）。 */
  readonly onPickParts?: (parts: readonly string[], additive: boolean) => void;
  /** 骨链完成：一次交出原型局部折点。 */
  readonly onDraftBone?: (points: readonly (readonly [number, number])[]) => void;
  /** 骨链待定点数（0 = 没有待定链）。 */
  readonly onBoneDraft?: (count: number) => void;
  /** 落件 / 骨链收尾成功：宿主退掉创建工具（工具不自己留在画布上）。 */
  readonly onCreateDone?: () => void;
  /** 拖框太小被丢弃：工具保留，宿主给一句状态栏提示，别静默。 */
  readonly onCreateDiscard?: () => void;
  /** 加一 = 让创建坞的「完成」落链（骨链 / 待定实例共用这把钥匙）。 */
  readonly finishKey?: number;
  /** 加一 = 让创建坞的「取消」丢掉当前链。 */
  readonly cancelKey?: number;
  /** 编辑态点中一个点（点空白 = null）。 */
  readonly onPickPoint?: (point: number | null) => void;
  /** Shift 点中的第二个点（再点一次同一个 / 点空白 = null）。 */
  readonly onPickSecond?: (point: number | null) => void;
  /** 编辑态空白左键拖框：批量选中（`additive` = Shift 并入）。 */
  readonly onPickPoints?: (points: readonly number[], additive: boolean) => void;
  readonly onPickEdges?: (edges: readonly (readonly [number, number])[], additive: boolean) => void;
  readonly onPickFaces?: (faces: readonly number[], additive: boolean) => void;
  /** 面内自由加点：落点已是骨局部。 */
  readonly onAddPoint?: (part: string, point: readonly [number, number]) => void;
  /** 编辑态点中一条边（`additive` = Shift 加选 / 减选）或空白。 */
  readonly onPickEdge?: (edge: [number, number] | null, additive: boolean) => void;
  readonly onPickFace?: (face: number | null, additive: boolean) => void;
  /** 对象态拆面：进入拾取后点中的面。 */
  readonly facePick?: string | null;
  readonly onPickFaceSplit?: (part: string, face: number) => void;
  /** 手绘会话中（M2-01）：按下开始一笔，抬笔结束；点用原型局部坐标。 */
  readonly brushActive?: boolean;
  readonly onBrushStroke?: (points: readonly (readonly [number, number])[], done: boolean) => void;
  /** 橡皮两档（M2-03）：按下开始擦，拖动连续擦，抬手 `done=true` 落一步；返回本帧预览 proto（undefined = 不变，null = 清除）。 */
  readonly eraseActive?: boolean;
  readonly eraserWidth?: number;
  readonly onErase?: (point: { readonly x: number; readonly y: number }, done: boolean) => FigProto | null | undefined;
  /** 引力场（M2-04）：只在编辑态点选择 + 几何实例时开；半径按画布短边的百分比。 */
  readonly fieldOn?: boolean;
  readonly fieldR?: number;
  readonly onFieldPoints?: (part: string, points: readonly (readonly [number, number])[]) => void;
  /** 手绘预览块（未完成的本批笔迹）：只参与绘制，不参与命中 / 量盒。 */
  readonly previewPart?: Part | null;
  /** 参考图（M3-09 → 参考图层）：底图 + 选中框 / 待定框定；交互回调在下面。 */
  readonly refView?: PaintRefView | null;
  /** 待定参考图在画布拖出虚线框：抬手交出世界框（由宿主落成 layerAddRef）。 */
  readonly onRefPlace?: (box: Box) => void;
  /** 解锁的参考图层拖框 / 拖角抬手：交出新的世界框（由宿主写 refBox）。 */
  readonly onRefBox?: (layerId: string, box: Box) => void;
  /** 对象态点到解锁的参考图层框：把当前层切到它（下一步才能拖动 / 缩放）。 */
  readonly onPickRefLayer?: (layerId: string) => void;
  /** 拖点抬手：整份点集一次落盘，按 `part` 找部件。 */
  readonly onPoints?: (part: string, points: readonly (readonly [number, number])[]) => void;
  /** 编辑态双击边：在边的中点加一个点（拓扑重排交给运行时）。 */
  readonly onInsertPoint?: (part: string, a: number, b: number, point: readonly [number, number]) => void;
  /** 拖角改盒（对象态）：落盘仍是"改这块的形"，与右栏数值同一条写盘路。 */
  readonly onBox: (part: string, box: Box) => void;
  /** 对象态整组拖动抬手：逐块落盘（按顺序提交）。 */
  readonly onBoxes?: (boxes: readonly { readonly id: string; readonly box: Box }[]) => void;
  /** 对象态整组旋转抬手：一次 `rotateAll` 原子提交（撤销也是一步）。 */
  readonly onRotates?: (edits: readonly RotateEdit[]) => void;
  /** 对象态整组缩放抬手：一次 `scaleAll` 原子提交（与 rotateAll 同一套原子口径）。 */
  readonly onScales?: (edits: readonly ScaleEdit[]) => void;
  /** 骨树拖动抬手：一次相似变换写到选中骨所在的整棵子树。 */
  readonly onRigs?: (bones: readonly string[], sim: RigSim) => void;
  /** 创建工具抬手 / 收尾：几何已换算到 `bone` 的局部坐标，盒由点集现算。 */
  readonly onDraftPart: (part: NewShapePart, bone: string | null, source: CreateSource) => void;
}

