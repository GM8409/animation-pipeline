// B1 · fig 引擎的形状（arch-1.6 H2 / H2.1 / H2.2）
//
// 这一份是**引擎私有区**：只有 runtime/interpreters/fig.ts 与契约夹具读它。
// InstanceView / DrawCall / 账本 / 相机里不许出现 Bone / Part / Paint——
// 只要它们不越过那条边界，"骨架语义错了"的代价就是改这一个文件加一份样例，
// 而不是重写变换链。隔离靠这条边界，不靠自觉。
import { z } from 'zod';
import { PoseParamsSchema } from './verbs.ts';
import { BoxSchema, IdSchema, RelPathSchema } from './primitives.ts';
import { LayerShape, assertLayers } from './fig-layer.ts';

const Num = z.number().finite();
const Vec2 = z.tuple([Num, Num]);
const Index = z.number().int().nonnegative();

/** 面：外环 + 若干洞环；索引指向 `ShapePaintShape.points`。 */
const FaceShape = z
  .object({
    loop: z.array(Index).min(3, '面至少 3 个点'),
    holes: z.array(z.array(Index).min(3, '洞环至少 3 个点')).optional(),
  })
  .strict();

const BoneShape = z
  .object({
    id: IdSchema,
    /** 父骨 id；根骨为 null。唯一性与"父必须已出现"由 assertFig 判，不在这里。 */
    parent: IdSchema.nullable(),
    /**
     * 静息位置：**相对父骨的偏移**（原型单位）；根骨的父是世界原点，所以根骨的 x/y 就是世界坐标。
     *
     * 2026-12-12 更正：B8a 曾写成"骨架局部绝对坐标"，理由是"draw 存绝对、换父只改层级"。
     * 读源码不是这样：`apps/paint/src/lib/rig.js` 的 `solve` 是 `x: px + b.x*cs - b.y*sn`，
     * `rig/bone.js` 的 `reparentBone` 换父也要重算这一根骨的局部偏移；`test_rig.js` 的 `edit2`
     * （父角 90°、子 `x:1`、拖到世界 (0,3) 断言 `len===2`）只有"局部偏移"才成立。
     * 无父骨的旧数据 `at:[dx,dy]` 与这里同义——所以这次更正一个数都不用改。
     */
    x: Num,
    y: Num,
    /** 静息角度，单位：度，**相对父骨**（R1：人能说出口的量，不是矩阵）。 */
    ang: Num,
    len: Num.nonnegative('骨长不能为负'),
    /**
     * 骨名（给人看的；`id` 才是引用键）。抄 draw 的 `boneNameInp` + `setBoneMeta('name')`：
     * 改名只写这一个字段，不动 `id`——`pose:<骨>`、`part.bone`、`limit` 全按 `id` 引用。
     * 空串由编辑层翻成"删掉这个名字"，schema 只收非空。
     */
    name: z.string().min(1).max(24).optional(),
    /** 角度限制（度），相对静息角的增量区间；`solve` 时夹取（draw 的 `limit`）。 */
    limit: Vec2.optional(),
  })
  .strict();

/**
 * 画法三型之一：几何形。
 *
 * 尺寸只认 `part.box`——不存在第二个 w/h。上一版这里是 `rect:{w,h,r}`，
 * 于是"这张卡多宽"有了两处答案，两者不一致时谁也说不清谁是权威。
 * `path` 是例外：它自带坐标，此时 box 是它的派生包围盒。
 */
const ShapePaintShape = z
  .object({
    type: z.literal('shape'),
    /**
     * 几何实例的点集（骨局部坐标）。**有它时它就是几何权威**：`box` 必须是这组点的包围盒，
     * 渲染按面 evenodd 走，`measure` 也按点集算（draw 的 `shape.points` / `doc/normalize.js`）。
     *
     * 没有 `points` 时允许 `box + radius` 这种紧凑写法：渲染前展开成点，仍然只走 mesh 一条路。
     * 这不是第二套渲染——`raster.rect` 不再被 shape 使用；展开由 `fig-shape.ts` 一处做。
     */
    points: z.array(Vec2).min(3, '点集至少 3 个点').optional(),
    /** 面（可带洞）；不写 = 把全部点按顺序当成一个闭合面。 */
    faces: z.array(FaceShape).optional(),
    /** 不闭合的线（只有线、没有面时用）；索引对。 */
    wires: z.array(z.tuple([Index, Index])).optional(),
    /** 实例态平滑强度 0–1.6（draw 的 `tension`）：只在渲染时把折线画圆，不回写点。 */
    tension: Num.min(0).max(1.6).optional(),
    /** SVG path d；坐标即骨局部。给了 path 就不再画点集（旧的可选画法，与 points 互斥）。 */
    path: z.string().min(1, 'path 不能为空串').optional(),
    /** 圆角半径（骨局部单位）；只对"没有 points 的 box 矩形"有意义，渲染前展开成圆角点。 */
    radius: Num.nonnegative('radius 不能为负').optional(),
    fill: z.string().min(1).optional(),
    stroke: z.string().min(1).optional(),
    lineWidth: Num.nonnegative().optional(),
  })
  .strict()
  .superRefine((paint, ctx) => {
    if (paint.path !== undefined && paint.points !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['points'],
        message: 'path 与 points 是两种几何来源，不能同时出现',
      });
    }
    if (paint.path !== undefined && (paint.faces !== undefined || paint.wires !== undefined || paint.tension !== undefined)) {
      ctx.addIssue({
        code: 'custom',
        path: ['path'],
        message: 'path 画法没有 faces/wires/tension；这些只对 points 有意义',
      });
    }
    if (paint.path !== undefined && paint.radius !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['radius'],
        message: 'path 自带形状，radius 只对 box 矩形生效，两者不能同时出现',
      });
    }
    if (paint.points !== undefined && paint.radius !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['radius'],
        message: 'points 已经是最终点集，不再叠 radius；圆角应在创建/编辑时写进 points',
      });
    }
    if (paint.points === undefined && (paint.faces !== undefined || paint.wires !== undefined || paint.tension !== undefined)) {
      ctx.addIssue({
        code: 'custom',
        path: ['points'],
        message: 'faces/wires/tension 需要 points；box 矩形没有可索引的点',
      });
    }
    const points = paint.points;
    if (points === undefined) return;
    const check = (indices: readonly number[], path: (string | number)[]): void => {
      indices.forEach((index, i) => {
        if (index >= points.length) {
          ctx.addIssue({
            code: 'custom',
            path: [...path, i],
            message: `点索引 ${index} 越界：points 只有 ${points.length} 个`,
          });
        }
      });
    };
    (paint.faces ?? []).forEach((face, i) => {
      check(face.loop, ['faces', i, 'loop']);
      (face.holes ?? []).forEach((hole, j) => check(hole, ['faces', i, 'holes', j]));
    });
    (paint.wires ?? []).forEach((wire, i) => check(wire, ['wires', i]));
  });

const TextPaintShape = z
  .object({
    type: z.literal('text'),
    text: z.string(),
    fontSize: Num.positive('fontSize 必须大于 0'),
    align: z.enum(['left', 'center', 'right']).optional(),
    fill: z.string().min(1).optional(),
  })
  .strict();

const MediaPaintShape = z
  .object({
    type: z.literal('media'),
    /** media/…，相对工程根（与 E12.4 产物里的相对路径同一套）。 */
    src: RelPathSchema,
    /** 骨局部锚点，缺省取 box 左上。 */
    anchor: Vec2.optional(),
    /** 'box'（缺省）按 box 拉伸；'intrinsic' 保持原比例内切。 */
    fit: z.enum(['box', 'intrinsic']).optional(),
    /** 帧序列；静帧不写。 */
    frames: z
      .object({
        count: z.number().int().positive('帧数必须为正整数'),
        cols: z.number().int().positive('列数必须为正整数'),
        from: z.number().int().nonnegative().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

const PaintShape = z.discriminatedUnion('type', [
  ShapePaintShape,
  TextPaintShape,
  MediaPaintShape,
]);

const PartShape = z
  .object({
    id: IdSchema,
    /**
     * 所在图层 id。层是容器，数组顺序决定整层 z；部件在层内的前后仍按 `parts` 数组顺序。
     * 旧原型没有 `layers` 时缺省为单默认层；新写入的部件必须带这一项。
     */
    layer: IdSchema.optional(),
    /** 实例自身显隐；层可见时才轮到它。缺省 true；与 draw 的 `shape.visible` 同义。 */
    visible: z.boolean().optional(),
    /**
     * 别名（给人看的），抄 draw 的 `shape.name`（默认「矩形 1」这种带空格的标签）。
     * **id 才是引用键**：`part.bone`、撤销、测试都按 `id`；改名只写这里，不动 id。
     * 与 `Bone.name` 同一条：显示层优先用它，没有就退回 `id`。
     */
    name: z.string().min(1).max(24).optional(),
    /**
     * 挂在哪根骨上（可空）。**空 = 部件按实例局部坐标画**，不吃任何骨变换——draw 里
     * `shape.binds: null` 的实例就是这条路。给了就必须是本原型 bones 里的 id。
     *
     * 语义是"该部件全部顶点权重 1、绑这一根骨"（`wts` 的退化形式），不是"骨属于这个部件"。
     *
     * **绑定落点（2026-12-12 定，替换 arch-1.6:53 的旧口径）**：这就是 draw 的 `shape.binds`，
     * 是**素材**的事实，只写在 `proto.json` 里。剪辑侧（clip / `InstanceView` / `appear.params`）
     * 不再有任何 `binds` 字段：编排只知道"这份素材说它能被 `pose:<骨>` 动"，不知道、也不该
     * 知道"这个部件挂在谁身上"。理由（用户第 4 次强调的职责线）：画素材的人从画实例到出素材
     * 全程不知道视频剪辑存在；剪辑时若还要动骨架结构，说明素材根本没装好。
     */
    bone: IdSchema.optional(),
    /** 骨局部矩形：画法放在哪、多大（按 paint.type 分权威，见 H2.2）。 */
    box: BoxSchema,
    /**
     * 骨局部自转（度），绕 box 中心，缺省 0。
     *
     * 为什么需要它：draw 的 shape 是点集，天然可以任意朝向。我们的部件是一个轴对齐矩形，
     * 删骨解绑（`deleteBoneOf`）时必须把骨静息帧的朝向记下来，否则矩形会被摆歪——
     * 那不是保留几何，是用实现便利改写语义。**注意 measure 也要认它**（四角先转再量）。
     */
    rot: Num.optional(),
    paint: PaintShape,
  })
  .strict();

const SocketShape = z
  .object({
    id: IdSchema,
    bone: IdSchema,
    at: Vec2,
    rot: Num.optional(),
    /** true = 只跟位置不跟旋转（杯子保持竖直，照抄 draw 的 socket.world）。 */
    world: z.boolean().optional(),
  })
  .strict();

/**
 * fig 原型：一套骨 + 一组部件 + 可选挂点。
 * `engine` 写在这里而不是"由外层联合隐含"：文件里的人必须能一眼看出这是哪种引擎，
 * 联合的判别键也要求每个分支自带它（zod 的 discriminatedUnion 按分支上的字面量选路）。
 */
export const FigProtoShape = z
  .object({
    kind: z.string().min(1, 'kind 不能为空'),
    engine: z.literal('fig'),
    /** 基本单位（draw 的 unit：头高），缺省 1。 */
    unit: Num.positive('unit 必须大于 0').optional(),
    /**
     * 骨架。**允许 0 根**：无骨原型只吃实例的基础变换（draw 的"空 rig 保持空"，
     * `test_skeleton.py::test_empty_rig_stays_empty_until_explicit_root_creation`）。
     * 根在前，父必须已出现。
     */
    bones: z.array(BoneShape),
    /**
     * 绘制顺序 = 数组顺序。**允许 0 个**（2026-12-12 改口）：空白素材是"新建素材"的起点，
     * 建出来就是 0 骨 0 部件、画布空白，靠对象态再往里加。
     *
     * 旧口径是 `min(1, '至少要有一个部件，否则量不出盒子')`——那句话的前提是"盒子只能由部件量"。
     * 空白素材把前提改了：0 部件量出 0×0 盒（`measureFig`），实例在片子里也就占一个点，
     * 不会有人误以为"有画面"。所以约束从 schema 挪进了 measure，schema 只描述形状。
     */
    parts: z.array(PartShape),
    /**
     * 图层容器，**数组顺序 = 整层 z（底→顶）**；每层的成员是 `parts` 里 `layer` 指向它的部件。
     * 旧原型可以没有这个字段：加载时按单个默认层处理，下一次写入新部件时补成真实层。
     */
    layers: z.array(LayerShape).optional(),
    sockets: z.array(SocketShape).optional(),
  })
  .strict();

export type FigProto = z.infer<typeof FigProtoShape>;
export type Bone = FigProto['bones'][number];
export type Part = FigProto['parts'][number];
export type { Layer } from './fig-layer.ts';
export type Socket = NonNullable<FigProto['sockets']>[number];
export type Paint = Part['paint'];

/**
 * fig 的构造参数：**没有**。
 *
 * 姿态曾经想放这里（`spec.pose`），那是错的：`spec` 是"它是什么"，
 * 姿态是"它现在什么样"，两者生命周期不同——一个随实例固化，一个被 `pose:<骨>` 逐帧改。
 * 姿态走 `InstanceView.structure`（structure 属性组），与位置、透明度各走各的组。
 */
export const FigSpecSchema = z.object({}).strict();

export type FigSpec = z.infer<typeof FigSpecSchema>;

/** 姿态：`{ 骨id: 增量度 }`。与 draw 的 `state.pose` 同形（增量、度、不落盘到原型）。 */
export const PoseSchema = z.record(IdSchema, z.number().finite());

/** 给 superRefine 用的最小上下文，不依赖 zod 的内部类型。 */
interface RefineCtx {
  addIssue(issue: { code: 'custom'; path: (string | number)[]; message: string }): void;
}

/**
 * H2.2 的四条校验。它们不是约定：这些数据一旦合法，B4 的骨链变换与 B5 的编译
 * 就会拿到无法解释的输入（父骨在后、part 指向不存在的骨）。
 *
 * **口径变更（B8d1，2026-12-11）**：旧口径是"根骨只能有一根，且必须是 bones[0]"。
 * 废掉的理由是 draw 的换父骨支持"回根"（`test_reparent_keeps_world_pose_and_follows_parent` 里
 * `_reparent(page,'armR',None)` 断言成功、属性面板的父骨下拉有 "" 这一项）——一个素材可以是
 * **多棵独立的骨架**（森林）。旧检查会把 draw 合法的数据判成非法，等于语义上比 draw 少一条。
 */
/** 有显式点集时，`box` 只能是派生缓存：它必须就是这组点的包围盒。 */
function assertPartBox(part: Part, index: number, ctx: RefineCtx): void {
  if (part.paint.type !== 'shape' || part.paint.points === undefined) return;
  const xs = part.paint.points.map(([x]) => x);
  const ys = part.paint.points.map(([, y]) => y);
  const bounded = {
    x: Math.min(...xs),
    y: Math.min(...ys),
    w: Math.max(...xs) - Math.min(...xs),
    h: Math.max(...ys) - Math.min(...ys),
  };
  const near = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-6;
  if (near(part.box.x, bounded.x) && near(part.box.y, bounded.y) && near(part.box.w, bounded.w) && near(part.box.h, bounded.h)) {
    return;
  }
  ctx.addIssue({
    code: 'custom',
    path: ['parts', index, 'box'],
    message: `box 必须等于 points 的包围盒：points 是 ${JSON.stringify(bounded)}，box 是 ${JSON.stringify(part.box)}`,
  });
}

export function assertFig(proto: FigProto, ctx: RefineCtx): void {
  const boneIds = new Set<string>();

  proto.bones.forEach((bone, i) => {
    if (i === 0) {
      if (bone.parent !== null) {
        ctx.addIssue({
          code: 'custom',
          path: ['bones', 0, 'parent'],
          message: '第一根骨必须是根骨（parent 为 null）',
        });
      }
    } else if (bone.parent !== null && !boneIds.has(bone.parent)) {
      ctx.addIssue({
        code: 'custom',
        path: ['bones', i, 'parent'],
        message: `父骨 "${bone.parent}" 必须排在它前面（骨按根到叶的顺序写）`,
      });
    }
    if (boneIds.has(bone.id)) {
      ctx.addIssue({
        code: 'custom',
        path: ['bones', i, 'id'],
        message: `骨 id "${bone.id}" 重复`,
      });
    }
    // 能力表里一根骨一条 `pose:<骨 id>`（arch-1.6 H2.2），冲突粒度也要从 action 名里解析骨名
    // （todo-3 前置发现 3）。骨 id 里一旦有 `:`，`pose:a:b` 就分不清是骨 `a:b` 还是骨 `a`。
    if (bone.id.includes(':')) {
      ctx.addIssue({
        code: 'custom',
        path: ['bones', i, 'id'],
        message: `骨 id "${bone.id}" 不许含 ":"：能力名是 "pose:<骨 id>"，冒号会让人分不清边界`,
      });
    }
    boneIds.add(bone.id);
  });

  const partIds = new Set<string>();
  assertLayers(proto, ctx);
  proto.parts.forEach((part, i) => {
    // `bone` 可空（无骨原型）；给了就必须真的存在——挂到一根不存在的骨上，
    // 运行时只能静默画在原点，那是"看起来对、其实错了"的一类。
    if (part.bone !== undefined && !boneIds.has(part.bone)) {
      ctx.addIssue({
        code: 'custom',
        path: ['parts', i, 'bone'],
        message: `部件挂的骨 "${part.bone}" 不存在`,
      });
    }
    if (partIds.has(part.id)) {
      ctx.addIssue({ code: 'custom', path: ['parts', i, 'id'], message: `部件 id "${part.id}" 重复` });
    }
    partIds.add(part.id);
    assertPartBox(part, i, ctx);
  });

  const socketIds = new Set<string>();
  for (const [i, socket] of (proto.sockets ?? []).entries()) {
    if (!boneIds.has(socket.bone)) {
      ctx.addIssue({
        code: 'custom',
        path: ['sockets', i, 'bone'],
        message: `挂点所在的骨 "${socket.bone}" 不存在`,
      });
    }
    if (socketIds.has(socket.id)) {
      ctx.addIssue({ code: 'custom', path: ['sockets', i, 'id'], message: `挂点 id "${socket.id}" 重复` });
    }
    socketIds.add(socket.id);
  }
}
