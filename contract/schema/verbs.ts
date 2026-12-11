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
export const AppearParamsSchema = z
  .object({
    proto: z.string().min(1, 'proto 不能为空：实例必须说清楚自己由哪个原型生出来'),
    x: z.number().optional(),
    y: z.number().optional(),
    /** 出生尺寸（局部）。fig 由几何决定、忽略它；程序化原型拿它当"给定的盒子"。 */
    w: z.number().nonnegative().optional(),
    h: z.number().nonnegative().optional(),
    /** 透明度从 → 到。不写就是"直接 1"，入场没有淡入。 */
    opacity: z.tuple([z.number(), z.number()]).optional(),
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
 * `{ slot, dx?, dy? }` 的 `dx/dy` 是相对落点的偏移（`move i7 C4 20 -30` 的 20 / -30）。
 * 落点名是否存在由 `assertSlots` 在加载期查（schema 看不到 project）。
 */
const ToSchema = z
  .object({
    x: z.number().optional(),
    y: z.number().optional(),
    slot: z.string().min(1, 'slot 不能为空').optional(),
    dx: z.number().optional(),
    dy: z.number().optional(),
  })
  .strict()
  .superRefine((to, ctx) => {
    const hasPoint = to.x !== undefined || to.y !== undefined;
    const hasOffset = to.dx !== undefined || to.dy !== undefined;
    if (to.slot !== undefined) {
      if (hasPoint) {
        ctx.addIssue({ code: 'custom', path: ['slot'], message: 'slot 与 x / y 只能二选一' });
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
      ctx.addIssue({ code: 'custom', path: ['dx'], message: 'dx / dy 只能跟 slot 一起用' });
    }
    const missing = to.x === undefined ? 'x' : to.y === undefined ? 'y' : undefined;
    if (missing !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: [missing],
        message: '落点要么给 x 与 y（世界坐标），要么给 slot（落点名，可选 dx / dy 偏移）',
      });
    }
  });

export const MoveParamsSchema = z
  .object({
    to: ToSchema,
    ease: z.enum(['linear', 'inOut']).optional(),
  })
  .strict();

export type AppearParams = z.infer<typeof AppearParamsSchema>;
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
 * 已实现的通用动词 → 参数 schema。
 *
 * 表外动词（`vanish` / `morph` / `derive` / `point`）不在这里，所以它们不被求值，
 * 也不算"坏文档"（见 `runtime/evaluate.ts` 的 pending）。
 */
export const IMPLEMENTED_VERBS = {
  appear: AppearParamsSchema,
  move: MoveParamsSchema,
  type: TypeParamsSchema,
  emphasize: EmphasizeParamsSchema,
} as const;

export type ImplementedVerb = keyof typeof IMPLEMENTED_VERBS;

export const isImplementedVerb = (action: string): action is ImplementedVerb =>
  Object.hasOwn(IMPLEMENTED_VERBS, action);
