// `window.PAINTLAB`：给实测脚本用的**可控**入口，照 draw 的 `window.DRAWLAB`（`apps/paint/src/agent.js`）。
//
// 为什么要有它（用户 2026-12-17 定的口径）：
//   点 UI 的脚本一改布局就全要重调；而且"点不到"会被误判成"功能坏了"。
//   draw 那边 agent 是直接按 id 选中、按规格创建、按 id 开关坞的——脚本只描述**要什么状态**，
//   不描述"手指怎么点"。这里照同样一套做，脚本里不再出现坐标。
//
// 边界：
//   - 只在 dev 挂（`import.meta.env.DEV`），生产构建里这段不生效；
//   - 只调本页已有的动作（setPart / setMode / beginPending / commitPending / 坞开关 / fit），
//     不新开旁路、不直接改 proto——写盘仍然走 `bones.edit` 那一条链；
//   - 读的 `box` / `points` 是契约里的原值（骨局部坐标），不在这里换算第二次。
import type { Box } from '../../contract/types.ts';
import type { BoneEdit } from '../../runtime/bones.ts';
import type { PaintDockId } from './docks/dock-layout.ts';
import type { CreateOptions, PaintCreateTool } from './ops/paint-create.ts';
import type { PaintEditView } from './canvas/paint-test-edit.ts';

const env = (import.meta as unknown as { env?: { DEV?: boolean } }).env;

export interface PaintLabPart {
  readonly id: string;
  readonly name: string | null;
  readonly type: string;
  readonly box: Box;
  /** 实例世界坐标（含自转、骨帧与 unit）：四角均值 / 四角 AABB / 四角，供绑定调试与行为断言。 */
  readonly worldCenter: { readonly x: number; readonly y: number };
  readonly worldBox: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
  readonly worldCorners: readonly { readonly x: number; readonly y: number }[];
  readonly points: number;
  readonly faces: number;
  readonly wires: number;
  readonly bound: boolean;
  /** 基准骨（坐标帧）；没绑 = null。 */
  readonly bone: string | null;
  /** 全部绑定关系（基准骨 + `binds` 去重；单骨长度 1，多骨长度 > 1）——测试直接断言关系，不猜 DOM。 */
  readonly binds: readonly string[];
  readonly selected: boolean;
}

/** 一根骨的只读快照（结构字段 + 静息世界骨段；测试点骨 / 断言骨链不必猜像素）。 */
export interface PaintLabBone {
  readonly id: string;
  readonly parent: string | null;
  readonly x: number;
  readonly y: number;
  readonly ang: number;
  readonly len: number;
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

export interface PaintLabState {
  readonly proto: string | null;
  readonly kind: string | null;
  readonly mode: string;
  readonly editSub: string;
  readonly part: string | null;
  readonly selParts: readonly string[];
  readonly bone: string | null;
  readonly createTool: string | null;
  readonly bonesVisible: boolean;
  /** 「创建」开着（工具条那颗点亮）：还没挑类型时 createTool 为 null，坞里只摆「可创建类别」。 */
  readonly createOpen: boolean;
  readonly pending: string | null;
  readonly boneChain: number;
  readonly solid: boolean;
  readonly docks: readonly string[];
  readonly layer: string | null;
  /** 当前选中的第一个点下标（编辑态点选中）；没选 = null。 */
  readonly point: number | null;
  /** 归点笔刷是否真的拿着（只有编辑 · 骨可激活）。 */
  readonly weightActive: boolean;
}

export interface PaintLab {
  /** 一眼看全当前状态（脚本的断言都从这里读，不再去 DOM 里猜）。 */
  readonly state: () => PaintLabState;
  /** 当前帧编辑态的点 / 边 / 面快照（与 `window.__paintEdit()` 同一份）；非编辑态 = null。 */
  readonly editView: () => PaintEditView | null;
  /** 当前素材的部件表。 */
  readonly parts: () => readonly PaintLabPart[];
  /** 直接选中一块（不点画布）；传 null = 清空选择。 */
  readonly select: (partId: string | null) => boolean;
  /** 直接选中一根骨（不点画布）；传 null = 清空选择。 */
  readonly selectBone: (boneId: string | null) => boolean;
  /** 切模式：object / edit / skeleton。 */
  readonly mode: (next: 'object' | 'edit' | 'skeleton') => string;
  /**
   * 按规格创建，不拖框。`pts` 是**素材局部坐标**：
   * rect / circle 传两个角点；line / poly 传整串点。
   * 返回待定实例 id（还没写盘），接着调 `commit()` 落盘。
   */
  readonly create: (kind: 'rect' | 'circle' | 'line' | 'poly', pts: readonly (readonly [number, number])[]) => string | null;
  /** 工具条「创建」点一下：点亮但不预选任何类型（坞里只摆「可创建类别」）；再调一次 = 关掉。 */
  readonly createToggle: () => void;
  /** 坞里点类型；传 null = 取消选中，回到只摆「可创建类别」那一步。 */
  readonly createPick: (kind: PaintCreateTool | null) => void;
  /** 待定实例写盘；返回服务端是否收下。 */
  readonly commit: () => Promise<boolean>;
  /** 新建空白原型并选中（与素材栏「＋」同一动作）；返回新 kind。 */
  readonly newProto: () => Promise<string | null>;
  /** 打开 / 切换素材（只改当前 kind；不点侧栏）。 */
  readonly open: (kind: string) => boolean;
  /** 当前素材的骨架快照（骨结构 + 静息世界骨段）。 */
  readonly bones: () => readonly PaintLabBone[];
  /** 直接跑一条骨 / 结构编辑（与 UI 同一条 `bones.editResult` 链；对象态写盘、编辑态落草稿）。 */
  readonly editBone: (change: BoneEdit) => Promise<{ readonly ok: boolean; readonly bone: string | null }>;
  /** 加根骨，返回新骨 id（对象态直接落盘）。 */
  readonly addRoot: () => Promise<string | null>;
  /** 在父骨末端加子骨，返回新骨 id（对象态直接落盘）。 */
  readonly addChild: (parentId: string, len?: number) => Promise<string | null>;
  /** 丢掉待定实例。 */
  readonly cancel: () => void;
  /** 删一块（写盘）；测试清理自己造的东西用。 */
  readonly remove: (partId: string) => Promise<boolean>;
  /** 改创建选项（圆角 / 顶点数 / 正方形…），等价于坞里拖滑杆。 */
  readonly options: (kind: PaintCreateTool, next: CreateOptions) => void;
  /** 按 id 开关坞。 */
  readonly dock: (id: PaintDockId, open: boolean) => void;
  /** 打回「适配素材」（顶栏那颗）。 */
  readonly fitView: () => void;
  /** 实色预览开关。 */
  readonly solid: (on: boolean) => void;
  /** 切编辑子态（点 / 线 / 面 / 骨）——等价于点工具条上那几颗。 */
  readonly sub: (next: 'point' | 'edge' | 'face' | 'bone') => string;
  /** 选中哪些边（不点画布）；传 null = 清空。 */
  readonly edges: (list: readonly (readonly [number, number])[] | null) => void;
  /** 按当前选中的边细分 n 段（不传 = 坞里的默认 4 段）：编辑态落草稿，对象态直接写盘。 */
  readonly subdivide: (n?: number) => void;
  /** 整块替换一块部件的点集（编辑态落草稿）——"改一下看看完成 / 取消亮不亮"用。 */
  readonly setPoints: (partId: string, points: readonly (readonly [number, number])[]) => void;
  /** 改一整只盒（对象态写盘；返回服务端是否收下）。 */
  readonly setBox: (partId: string, box: Box) => Promise<boolean>;
  /** 改别名（实例属性坞「名称」）；null = 清掉别名。dev-only 透传，不走 UI。 */
  readonly rename: (partId: string, name: string | null) => void;
  /** 改画法（填色 / 描边 / 线宽）：与坞里 onStyle 同一条链。dev-only 透传。 */
  readonly style: (partId: string, style: { readonly fill?: string | null; readonly stroke?: string | null; readonly lineWidth?: number | null }) => void;
  /** 透明度拖动中：只进预览替身，不落盘（照 PartAlphaField 的 onChange）。 */
  readonly alphaPreview: (partId: string, alpha: number) => void;
  /** 透明度松手：把最终值写一次盘（照 PartAlphaField 的 onAlphaEnd）。 */
  readonly alphaCommit: (partId: string, alpha: number) => void;
  /** 平滑拖动中：只进预览替身，不落盘（照 PartStrokeFields 的 onChange）。 */
  readonly tensionPreview: (partId: string, tension: number) => void;
  /** 平滑松手：一条 style 落盘（照 PartStrokeFields 的 onPointerUp）。 */
  readonly tensionCommit: (partId: string, tension: number) => void;
  /** 绑到一根骨（追加关系：同链多骨累积，跨链拒绝；几何不动）。dev-only 透传。 */
  readonly bind: (partId: string, boneId: string) => Promise<boolean>;
  /** 整件解绑（与坞里「解除绑定」同一条链）。dev-only 透传。 */
  readonly unbind: (partId: string) => Promise<boolean>;
  /** 撤销 / 重做：按当前模式走各自的分域路由（编辑态 = 会话草稿栈）。 */
  readonly undo: () => void;
  readonly redo: () => void;
  /** 编辑会话的「完成」/「取消」（工具栏那两颗）。 */
  readonly commitEdit: () => void;
  readonly cancelEdit: () => void;
  /** 归点笔刷开关（与权重坞同一 `weight.toggle()`）；测试区分"未激活不走 0.12 压暗 / 激活才压暗"。 */
  readonly weightToggle: () => void;
}

export function exposePaintLab(lab: PaintLab): void {
  if (env === undefined || env.DEV !== true) return;
  (window as unknown as { PAINTLAB?: PaintLab }).PAINTLAB = lab;
}

export function clearPaintLab(): void {
  if (env === undefined || env.DEV !== true) return;
  delete (window as unknown as { PAINTLAB?: PaintLab }).PAINTLAB;
}