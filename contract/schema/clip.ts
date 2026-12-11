// B0a · Clip（arch-2 E13 / arch-1.7 D3）
//
// exit 与 cam 都是必填：缺省会让 B4 补一次迁移（todo-1 数据结构形状表）。
// bid 的唯一性在这里校验——存盘时不查，两条行为同 bid 会让撤销与拖块全部错位（todo-1 已知坑 3）。
import { z } from 'zod';
import { BehaviorSchema } from './behavior.ts';
import { BoxSchema, DurationSchema, IdSchema, InstanceIdSchema, SecsSchema } from './primitives.ts';

/** 出口缝（arch-0 A3：缝是关系，不是段的属性；落到数据上归出边，见 arch-2 E13 第 2 条）。 */
export const SeamSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('cut') }),
  z.object({ kind: z.literal('fade'), dur: DurationSchema }),
]);

/**
 * 取景轨：一个 key 就是硬切，多个就是推拉摇（arch-3 F4）。
 *
 * **`at` 必须严格递增**：插值只扫一遍区间，遇到乱序会静默取到"看起来还行"的一帧。
 * 静默排序更糟——文件里的书写顺序与求值顺序不一致，改一个数就跳帧（B4 前置结论 4）。
 */
export const CamTrackSchema = z.object({
  keys: z
    .array(z.object({ at: SecsSchema, rect: BoxSchema }))
    .min(1, 'cam.keys 至少要有一个关键帧：没有取景就没有画面')
    .superRefine((keys, ctx) => {
      keys.forEach((key, i) => {
        const prev = keys[i - 1];
        if (prev === undefined) return;
        if (!(key.at > prev.at)) {
          ctx.addIssue({
            code: 'custom',
            path: [i, 'at'],
            message: `取景关键帧的 at 必须严格递增：keys[${i - 1}]=${prev.at} → keys[${i}]=${key.at}`,
          });
        }
      });
    }),
});

export const ClipSchema = z
  .object({
    id: IdSchema,
    duration: DurationSchema,
    /** 从上一段接过来的实例（carry）。第一段为空数组，不是缺省。 */
    entry: z.array(InstanceIdSchema),
    exit: SeamSchema,
    cam: CamTrackSchema,
    behaviors: z.array(BehaviorSchema),
  })
  .strict()
  .superRefine((clip, ctx) => {
    const firstSeen = new Map<string, number>();
    clip.behaviors.forEach((behavior, i) => {
      const first = firstSeen.get(behavior.bid);
      if (first === undefined) {
        firstSeen.set(behavior.bid, i);
        return;
      }
      ctx.addIssue({
        code: 'custom',
        path: ['behaviors', i, 'bid'],
        message: `bid 重复：与 behaviors[${first}] 的 "${behavior.bid}" 相同`,
      });
    });
  });

export type Clip = z.infer<typeof ClipSchema>;
