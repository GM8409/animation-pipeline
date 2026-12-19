// B1 · fig 引擎的形状（arch-1.6 H2 / H2.1 / H2.2）
//
// 这一份是**引擎私有区**：只有 runtime/interpreters/fig.ts 与契约夹具读它。
// InstanceView / DrawCall / 账本 / 相机里不许出现 Bone / Part / Paint——
// 只要它们不越过那条边界，"骨架语义错了"的代价就是改这一个文件加一份样例，
// 而不是重写变换链。隔离靠这条边界，不靠自觉。
import { z } from 'zod';

/** fig 骨姿态动作参数（`pose:<骨>` 的 `deg` 增量度）；原先住在旧 verbs 表里，洗牌后归 fig 私有契约。 */
export const PoseParamsSchema = z.object({ deg: z.number().finite() }).strict();
import { BoxSchema, IdSchema, RelPathSchema } from './primitives.ts';
import { LayerShape } from './fig-layer.ts';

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
    /**
     * 范围归点半径（原型单位，draw 的 `bone.wtR`）：0 / 缺省 = 不参与范围归点。
     * 只给「应用范围权重」用，不参与渲染；逐点权重仍是唯一事实。
     */
    wtR: Num.nonnegative('归点半径不能为负').optional(),
  })
  .strict();

/**
 * 画法三型之一：几何形。
 *
 * 尺寸只认 `part.box`——不存在第二个 w/h。上一版这里是 `rect:{w,h,r}`，
 * 于是"这张卡多宽"有了两处答案，两者不一致时谁也说不清谁是权威。
 * `path` 是例外：它自带坐标，此时 box 是它的派生包围盒。
 */
/** 逐点权重的一格：骨 id + 正权重；同一数组内已归一（和 ≈ 1）。 */
const WeightShape = z
  .object({
    bone: IdSchema,
    w: Num.positive('权重要大于 0'),
  })
  .strict();

/**
 * 手绘笔迹（draw 的 `stroke`）：颜色 / 笔宽 / 浓度 + 折线点，全部在同一套局部坐标里。
 *
 * 手绘实例不是"另一种图层"，只是**不可逐点编辑的实例**：`points` / `faces` / `wires`
 * 那些几何工具对它一律不适用（各处 `!== 'shape'` 的守卫天然把它挡在外面）。
 */
const StrokeShape = z
  .object({
    color: z.string().min(1),
    width: Num.positive('笔宽要大于 0'),
    /** 浓度 0–1；缺省 1（draw 的 `stroke.alpha`）。 */
    alpha: Num.min(0).max(1).optional(),
    /**
     * 橡皮擦除笔（有序操作，和绘画笔按数组顺序执行）：true = 这条不是颜料，而是把之前画好的内容
     * 按 `width` 描边范围挖掉（destination-out）。这样擦除可以任意挖洞、啃边，后面再画的笔迹还能盖回去。
     */
    erase: z.literal(true).optional(),
    /** 折线点（部件 box 局部坐标，至少两点才算一笔）。 */
    points: z.array(Vec2).min(2, '一笔至少 2 个点'),
  })
  .strict();

/**
 * 几何实例的静息纹理（draw 参考图抠图提取）：位图资产 + 在原型局部坐标里的贴图矩形。
 * 手绘笔迹仍走 `strokes`；渲染时两者一起作为静息表面纹理，按蒙皮后的三角网逐三角形变形。
 */
const ShapeTextureShape = z
  .object({
    /** 工程内图片资产路径（`media/tex/...`）。 */
    src: RelPathSchema,
    /** 位图映射到的静息矩形（与 `points` / `box` 同坐标系）；位图整张拉伸铺满这个矩形。 */
    rect: BoxSchema,
  })
  .strict();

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
    /**
     * 附在几何实例上的手绘笔迹（draw 的 `shape.strokes`）：只加画，不参与点 / 面拓扑。
     * 手绘实例走 `type:'paint'`，两种画法共用同一份 `StrokeShape`。
     */
    strokes: z.array(StrokeShape).min(1).optional(),
    /** 整件几何的静息位图纹理（参考图提取）；与 `strokes` 一起随蒙皮网格变形。 */
    texture: ShapeTextureShape.optional(),
  })
  .strict()
  .superRefine((paint, ctx) => {
    if (paint.texture !== undefined && paint.path !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['texture'],
        message: 'texture 只支持 points 网格，path 画法没有可蒙皮的三角网',
      });
    }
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
    /** 静息原型空间锚点，缺省取 box 左上。 */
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

/**
 * 手绘画法（draw 的 `kind:'paint'`）：一批笔迹就是一个实例。
 * 外框不由作者写，按笔迹包围盒算（`fig-strokes.strokeBoxOf`）。
 */
const StrokePaintShape = z
  .object({
    type: z.literal('paint'),
    strokes: z.array(StrokeShape).min(1, '手绘实例至少要有一笔'),
  })
  .strict();

const PaintShape = z.discriminatedUnion('type', [
  ShapePaintShape,
  TextPaintShape,
  MediaPaintShape,
  StrokePaintShape,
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
     * 素材自带的整体透明度 0–1，缺省 1（draw 的 `shape.alpha`）。
     *
     * **与剪辑的 `InstanceView.alpha` 是乘法关系，不是双写**：这里写"这份素材本身多透"，
     * 剪辑 alpha 写"这个实例此刻多可见"；`render.ts` 先把 view.alpha 压到 raster，
     * `drawFig` 再乘 `part.alpha` × 层透明度 × 逐笔浓度。素材页只动这一个字段。
     */
    alpha: z.number().min(0).max(1).optional(),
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
     * 2026-12-18 脱钩后：它只是主绑定关系 id，**不再是几何坐标基准帧**。部件几何始终存在
     * 静息原型空间；没有 `wts` 时全部顶点按这根骨的刚体变换跟动，有 `wts` 时权重表决定
     * 每个点实际跟哪些骨。
     *
     * **绑定落点（2026-12-12 定，替换 arch-1.6:53 的旧口径）**：这就是 draw 的 `shape.binds`，
     * 是**素材**的事实，只写在 `proto.json` 里。剪辑侧（clip / `InstanceView` / `appear.params`）
     * 不再有任何 `binds` 字段：编排只知道"这份素材说它能被 `pose:<骨>` 动"，不知道、也不该
     * 知道"这个部件挂在谁身上"。理由（用户第 4 次强调的职责线）：画素材的人从画实例到出素材
     * 全程不知道视频剪辑存在；剪辑时若还要动骨架结构，说明素材根本没装好。
     */
    bone: IdSchema.optional(),
    /**
     * 这个部件的点集能受哪些骨影响（draw 的 `shape.binds`）。对称多对多：没有主从，
     * 只要骨在表里，就能把该骨权重刷到点上。`binds` 只写关系，不改几何坐标系。
     */
    binds: z.array(IdSchema).optional(),
    /**
     * 逐点权重（draw 的 `shape.wts`）：与 `paint.points` 同长，`null` = 该点无权重（姿态里静止）。
     * 有权重的点按 `sum(w * rigidAt(rest[bone] → now[bone])) `变形；没有这一项时退回
     * `bone` 的"全部顶点权重 1"。
     */
    wts: z.array(z.array(WeightShape).min(1).nullable()).optional(),
    /** 静息原型空间矩形：画法放在哪、多大（按 paint.type 分权威，见 H2.2）。 */
    box: BoxSchema,
    /**
     * 静息原型空间自转（度），绕 pivot / box 中心，缺省 0。
     * 几何始终按静息世界保存；绑定、改静息骨都不再改写它。
     */
    rot: Num.optional(),
    /**
     * 自转支点（静息原型空间，与 `box` 同一坐标系）；缺省 = `box` 中心。
     *
     * 为什么不能只让 `rot` 绕盒中心：组旋转时每块要绕**组中心**转，支点跟着转走，
     * 而局部几何只平移不转（draw 的 `applySimilarityToInstance` 同一条：支点走、
     * 原始点只缩放）。如果支点永远等于盒中心，"绕组中心"就会退化成"每块各自原地转"。
     * `rot` 为 0 时没有意义，编辑层应把两个键一起删掉（draw 的 `instSetRot` 也这样）。
     */
    pivot: Vec2.optional(),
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
    /** 几何坐标口径：'world' = 部件几何存静息原型空间，绑定只写关系（2026-12-18 脱钩）。 */
    coords: z.literal('world').optional(),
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
     *
     * 2026-12-13 起**必须有**（至少一层）：旧原型在磁盘上已经迁到新形状，读侧不再为缺 `layers`
     * 兜单默认层——缺了就是坏文件，schema 直接拒。`part.layer` 仍可缺，读侧归第一层，
     * 新写入的部件一定带层。
     */
    layers: z.array(LayerShape).min(1),
    /**
     * 色板（draw `state.project.palette`）：`{ token: 色值 }`，缺省回落到十个默认色。
     * 颜色字段里写 token（如 `"fill": "blue"`）就取这里；写 `#rrggbb` / `rgba()` 照原样用。
     * 只有读，没有编辑器——draw 也没有色板编辑器，token 是给素材作者手写 / 主题覆盖的。
     */
    palette: z.record(z.string().min(1), z.string().min(1)).optional(),
    /**
     * 姿态 IK 链（draw `project.skeleton.ik`）：链按根→末端排列，必须是相邻父子单链；
     * `enabled` 缺省 true。它属于骨架编辑状态，随原型保存；删骨 / 换父后失效会自动摘除。
     */
    ik: z
      .object({
        chain: z.array(IdSchema).min(2),
        bend: Num.optional(),
        enabled: z.boolean().optional(),
      })
      .strict()
      .optional(),
    sockets: z.array(SocketShape).optional(),
  })
  .strict();

export type FigProto = z.infer<typeof FigProtoShape>;
export type Bone = FigProto['bones'][number];
export type Part = FigProto['parts'][number];
export type { Layer, LayerGroup, RefLayer, RefLayerData } from './fig-layer.ts';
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

