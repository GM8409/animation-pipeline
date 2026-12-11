// B1b · 通用动词的参数形状（arch-1.7 D7）
//
// 两条口径，都在这里落地：
//   1. **`dur` 不在 params 里**。时长是行为自己的字段（`Behavior.dur`），
//      参数里再写一份就是两个时间来源——改一个，另一个不跟着变。
//   2. **参数里不许出现我们还没实现的键**（`effect` 那种）。写了就只在加载期报错，
//      不许静默忽略：静默忽略的画面上"少一个动画"，而没人知道。
import { z } from 'zod';

/** 位置：world 坐标。`x` / `y` 要么都给、要么都不给——只给一个说明写错了。 */
export const AppearParamsSchema = z
  .object({
    x: z.number().optional(),
    y: z.number().optional(),
    /** 透明度从 → 到。不写就是"直接 1"，入场没有淡入。 */
    opacity: z.tuple([z.number(), z.number()]).optional(),
  })
  .strict()
  .superRefine((params, ctx) => {
    if ((params.x === undefined) !== (params.y === undefined)) {
      ctx.addIssue({
        code: 'custom',
        path: [params.x === undefined ? 'x' : 'y'],
        message: 'x 与 y 要么都给、要么都不给：只给一个，另一个该落哪没人知道',
      });
    }
  });

/**
 * 落点：世界坐标，或者一个落点名。
 *
 * 写成一个对象 + superRefine，不用 `z.union`：union 的错误路径停在 `to` 上，
 * 只说"Invalid input"；拆开写能报到 `to.y`——人一晚上要找的就是这个键。
 * `{ slot }` 要等 B2 的 `project.slots`（R12），B1 只认坐标，求值时点名 B2。
 */
const ToSchema = z
  .object({
    x: z.number().optional(),
    y: z.number().optional(),
    slot: z.string().min(1, 'slot 不能为空').optional(),
  })
  .strict()
  .superRefine((to, ctx) => {
    const hasPoint = to.x !== undefined || to.y !== undefined;
    if (to.slot !== undefined) {
      if (hasPoint) {
        ctx.addIssue({ code: 'custom', path: ['slot'], message: 'slot 与 x / y 只能二选一' });
      }
      return;
    }
    const missing = to.x === undefined ? 'x' : to.y === undefined ? 'y' : undefined;
    if (missing !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: [missing],
        message: '落点要么给 x 与 y（世界坐标），要么给 slot（B2 的落点名）',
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
 * B1 已实现的通用动词 → 参数 schema。表外动词（`type` / `emphasize` / …）不在这里，
 * 所以它们不被求值，也不算"坏文档"（见 runtime/evaluate.ts 的 pending）。
 */
export const IMPLEMENTED_VERBS = {
  appear: AppearParamsSchema,
  move: MoveParamsSchema,
} as const;

export type ImplementedVerb = keyof typeof IMPLEMENTED_VERBS;

export const isImplementedVerb = (action: string): action is ImplementedVerb =>
  action === 'appear' || action === 'move';
