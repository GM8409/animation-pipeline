// B1b · 通用动词的参数形状（arch-1.7 D7）
//
// 两条口径，都在这里落地：
//   1. **`dur` 不在 params 里**。时长是行为自己的字段（`Behavior.dur`），
//      参数里再写一份就是两个时间来源——改一个，另一个不跟着变。
//   2. **参数里不许出现我们还没实现的键**（`effect` 那种）。写了就只在加载期报错，
//      不许静默忽略：静默忽略的画面上"少一个动画"，而没人知道。
import { z } from 'zod';

/**
 * 出生初值的成对字段。**一份定义，两处使用**：
 *   - 这里：`x` 与 `y`、`w` 与 `h` 必须同在（校验）；
 *   - `runtime/evaluate.ts`：两个都有才写进 `at` / `size`（求值）。
 *
 * 分成两处各写一遍的代价已经见过：B2 加第五个字段（`rotate0`、`z`）时，
 * 改 schema 忘了改求值，就是"通过了校验但没生效"——最难查的那类。
 */
export const SEED_PAIRS = [
  { a: 'x', b: 'y', group: 'at', why: '只给一个，另一个该落哪没人知道' },
  { a: 'w', b: 'h', group: 'size', why: '宽度没有高度，盒子画不出来' },
] as const;

export type SeedPair = (typeof SEED_PAIRS)[number];
export type SeedGroup = SeedPair['group'];

/**
 * 位置：world 坐标。`x` / `y` 要么都给、要么都不给——只给一个说明写错了。
 *
 * `proto` 是**实例与原型的唯一绑定点**：数据里没有实例表（B8 推论 1），
 * 所以"这是谁生出来的"只能写在出生那一条上。没有它，id 就只是个字符串，
 * 渲染时无从知道该调哪份素材——这是 B0 的 demo 留下的真缺口（change.log #014）。
 */
/** 渐入 / 渐出过渡：贴着存在区间的左 / 右端，`dur` 是它占用的真实时间。 */
export const FadeParamsSchema = z
  .object({
    dur: z.number().finite().positive('渐入/渐出时长必须大于 0'),
    opacity: z.tuple([z.number(), z.number()]).optional(),
  })
  .strict();
export type FadeParams = z.infer<typeof FadeParamsSchema>;

export const AppearParamsSchema = z
  .object({
    proto: z.string().min(1, 'proto 不能为空：实例必须说清楚自己由哪个原型生出来'),
    x: z.number().optional(),
    y: z.number().optional(),
    /** 出生尺寸（局部）。fig 由几何决定、忽略它；程序化原型拿它当"给定的盒子"。 */
    w: z.number().nonnegative().optional(),
    h: z.number().nonnegative().optional(),
    /** 整体等比缩放（出生时一次性给定，围绕实例原点缩放；不写 = 1）。 */
    scale: z.number().positive('scale 必须大于 0').optional(),
    /** 整体旋转（度，屏幕 y 向下顺时针为正，围绕实例原点；不写 = 0）。 */
    rot: z.number().optional(),
    /** 旧数据的入场透明度：读取时由 `normalizeClip` 迁进 `enter`，新写不再产生。 */
    opacity: z.tuple([z.number(), z.number()]).optional(),
    /** 渐入过渡：贴存在左端；不写 = 硬出现（瞬时满透明度）。 */
    enter: FadeParamsSchema.optional(),
    /** 渐出过渡：贴存在右端；不写 = 存在区间走完即消失。 */
    exit: FadeParamsSchema.optional(),
    /**
     * 视差层（arch-3 F2 第 4 条 / R5）：`0` = 不跟镜头动，`1` = 完全跟随。不写就是 1。
     * **不进世界盒、不进 z 序**：它只在 world→screen 的最后一步乘，所以同一 t 的盒子与它无关。
     */
    depth: z.number().min(0).max(1).optional(),
  })
  .strict()
  .superRefine((params, ctx) => {
    for (const pair of SEED_PAIRS) {
      const hasA = params[pair.a] !== undefined;
      const hasB = params[pair.b] !== undefined;
      if (hasA === hasB) continue;
      ctx.addIssue({
        code: 'custom',
        path: [hasA ? pair.b : pair.a],
        message: `${pair.a} 与 ${pair.b} 要么都给、要么都不给：${pair.why}`,
      });
    }
  });

/**
 * 落点：世界坐标，或者一个落点名（B2，R12）。
 *
 * 写成一个对象 + superRefine，不用 `z.union`：union 的错误路径停在 `to` 上，
 * 只说"Invalid input"；拆开写能报到 `to.y`——人一晚上要找的就是这个键。
 * `{ mark, dx?, dy? }` 的 `dx/dy` 是相对落点的偏移（`move i7 C4 20 -30` 的 20 / -30）。
 * 名字用 `mark` 不用 `slot`：paint 的 `slot` 是废弃的图层分区标签，同名会让读者先想错（见 `project.ts`）。
 * 落点名是否存在由 `assertMarks` 在加载期查（schema 看不到 project）。
 */
const ToSchema = z
  .object({
    x: z.number().optional(),
    y: z.number().optional(),
    mark: z.string().min(1, '落点名不能为空').optional(),
    dx: z.number().optional(),
    dy: z.number().optional(),
  })
  .strict()
  .superRefine((to, ctx) => {
    const hasPoint = to.x !== undefined || to.y !== undefined;
    const hasOffset = to.dx !== undefined || to.dy !== undefined;
    if (to.mark !== undefined) {
      if (hasPoint) {
        ctx.addIssue({ code: 'custom', path: ['mark'], message: 'mark 与 x / y 只能二选一' });
      }
      if ((to.dx === undefined) !== (to.dy === undefined)) {
        ctx.addIssue({
          code: 'custom',
          path: [to.dx === undefined ? 'dx' : 'dy'],
          message: 'dx 与 dy 要么都给、要么都不给',
        });
      }
      return;
    }
    if (hasOffset) {
      ctx.addIssue({ code: 'custom', path: ['dx'], message: 'dx / dy 只能跟 mark 一起用' });
    }
    const missing = to.x === undefined ? 'x' : to.y === undefined ? 'y' : undefined;
    if (missing !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: [missing],
        message: '落点要么给 x 与 y（世界坐标），要么给 mark（落点名，可选 dx / dy 偏移）',
      });
    }
  });

export const MoveParamsSchema = z
  .object({
    to: ToSchema,
    ease: z.enum(['linear', 'inOut']).optional(),
  })
  .strict();

/**
 * `vanish`：退场 / 消失（D7 的第八个动词，与 `appear` 是一对）。
 *
 * 只收 `opacity`：不写就按 `[1, 0]` 淡出；淡出结束（`at + dur`）实例不再在场，
 * 不再进 `frameAt().instances`，也点不中。`edit: true` 时视为未发生（D11），
 * 否则编辑态看不见已经被收掉的实例。
 */
export const VanishParamsSchema = z
  .object({
    opacity: z.tuple([z.number(), z.number()]).optional(),
  })
  .strict();

export type AppearParams = z.infer<typeof AppearParamsSchema>;
export type VanishParams = z.infer<typeof VanishParamsSchema>;
export type MoveParams = z.infer<typeof MoveParamsSchema>;

/**
 * `type`：逐字揭示。**只收 `text`，不收 `speed`。**
 *
 * `speed`（每秒几个字）与 `dur` 是同一个事实的两种写法：给了 `dur`，速度就是
 * `length / dur`，是派生量。参数里再收一份，就是两个时间来源（与 `dur` 不进
 * `appear.params` 同一条理由，#013）。
 */
export const TypeParamsSchema = z
  .object({
    text: z.string(),
  })
  .strict();

/**
 * `emphasize`：注意力强度。**只收目标值 `level`，不收 `from`。**
 *
 * 起点就是"这一刻实例的 `focus`"，那是求值器已有的量；再收一个 `from` 就有两个起点。
 * （todo-3 原写 `{ level?, from?, to? }`，`to` 与 `level` 重复、`from` 与现状重复，已收成一个。）
 */
export const EmphasizeParamsSchema = z
  .object({
    /** 0..1；不写就是 1（强调到底）。 */
    level: z.number().min(0).max(1).optional(),
  })
  .strict();

export type TypeParams = z.infer<typeof TypeParamsSchema>;
export type EmphasizeParams = z.infer<typeof EmphasizeParamsSchema>;

/**
 * `morph`：改实例尺寸（`shape` 组）。**只收 `w` / `h`，不收 `r`。**
 *
 * 圆角是原型部件的 `paint.radius`，实例级圆角要先有"实例级 shape"的 schema，B5 不做
 * （2026-12-11 定）。`to` 至少要给一个分量：两个都不给，这次形变没有目标。
 * 对 `engine:'fig'` 的原型**画面不变**（`measureFig` 只吃原型几何，不吃实例尺寸）；
 * 有可见效果的是程序化原型（`measure(box)` 拿给定盒子算，如 `spark`）。
 */
const MorphParamsSchema = z
  .object({
    to: z
      .object({
        w: z.number().nonnegative().optional(),
        h: z.number().nonnegative().optional(),
      })
      .strict()
      .refine((to) => to.w !== undefined || to.h !== undefined, {
        message: 'morph.to 至少要给 w 或 h：两个都不给，这次形变没有目标',
        path: ['w'],
      }),
    ease: z.enum(['linear', 'inOut']).optional(),
  })
  .strict();

/**
 * `derive`：把一根骨的**当前角度**派给另一根（`structure` 组）。
 *
 * 只收骨 id（2026-12-11 定；todo-6 草稿里的 `cell:2` 在 schema 里没有这个命名空间）。
 * 骨是否存在由 `buildStage` 查——schema 看不到原型，而写错一个骨名不会有画面提示。
 */
const DeriveParamsSchema = z
  .object({
    from: z.string().min(1, 'from 不能为空：派生要有来源骨'),
    to: z.string().min(1, 'to 不能为空：派生要有目标骨'),
  })
  .strict()
  .superRefine((params, ctx) => {
    if (params.from === params.to) {
      ctx.addIssue({ code: 'custom', path: ['to'], message: 'from 与 to 是同一根骨：派生没有意义' });
    }
  });

/**
 * `point`：指向一个目标（`relation` 组）。**只进账本与 `callHash`**。
 *
 * B5 没有任何 relation 渲染面（arch-1.6：relation 归 B8），所以 `style` 不收——
 * 收了没人读，就是"校验通过但没生效"，比报错更难查。
 */
const PointParamsSchema = z
  .object({
    target: z.union([
      z.string().min(1, 'target 不能为空'),
      z.object({ x: z.number(), y: z.number() }).strict(),
    ]),
  })
  .strict();

/**
 * `pose:<骨>` 的参数：只有 `deg`（增量度）。
 *
 * 名义上是 fig 的派生能力（H2.2），但**求值器要读它**（`evaluate.ts` 按 `pose:` 前缀分派），
 * 而 `contract/schema/fig.ts` 是引擎私有区、只许 `contract/` 与 `runtime/interpreters/` 读
 * （check-layers）。所以参数形状放这里，fig 的解释器反过来引它——能力表与参数表同源。
 */
export const PoseParamsSchema = z.object({ deg: z.number().finite() }).strict();

export type PoseParams = z.infer<typeof PoseParamsSchema>;

export type MorphParams = z.infer<typeof MorphParamsSchema>;
export type DeriveParams = z.infer<typeof DeriveParamsSchema>;
export type PointParams = z.infer<typeof PointParamsSchema>;

/**
 * 已实现的通用动词 → 参数 schema。
 *
 * `vanish` 与 `appear` 成对：前者管收场、后者管出生。表外动作（素材自定义能力）
 * 仍不被求值，记进账本的 `pending`（见 `runtime/evaluate.ts`）。
 */
export const IMPLEMENTED_VERBS = {
  appear: AppearParamsSchema,
  vanish: VanishParamsSchema,
  move: MoveParamsSchema,
  morph: MorphParamsSchema,
  type: TypeParamsSchema,
  emphasize: EmphasizeParamsSchema,
  derive: DeriveParamsSchema,
  point: PointParamsSchema,
} as const;

export type ImplementedVerb = keyof typeof IMPLEMENTED_VERBS;

export const isImplementedVerb = (action: string): action is ImplementedVerb =>
  Object.hasOwn(IMPLEMENTED_VERBS, action);
