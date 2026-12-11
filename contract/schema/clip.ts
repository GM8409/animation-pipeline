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

/**
 * 组：draw 的 `layer.groups`（`objects.js:241`）。**语义是"成员集合 + 对象态选择展开"**，
 * 不是新的渲染单位、也不是父级变换——成员各自渲染，组只决定"点一个算选几个"。
 *
 * 为什么挂在 clip 上而不是 project：draw 明确"组合只支持同一图层内的实例"（`objects.js:223`），
 * 我们的同构约束是"同一段"。挂在 clip 上还有一条硬好处：删实例与清组落在**同一个文件**里，
 * 一次写、一次撤销，不会出现"clip 删了人、project 还留着 1 人组"的中间态。
 *
 * `min(2)` 抄 draw 的 `pruneLayerGroups`（`doc/normalize.js`）：成员不足两个的组会被删掉，
 * 所以文件里永远不该存在 1 人组；校验挡住它，别让"合法但没人用"的组慢慢堆积。
 */
export const GroupSchema = z
  .object({
    id: z.string().min(1, '组 id 不能为空'),
    name: z.string().min(1, '组名不能为空'),
    ids: z.array(InstanceIdSchema).min(2, '组至少要有两个成员：draw 的 pruneLayerGroups 会删掉不足两个的组'),
  })
  .strict();

export type Group = z.infer<typeof GroupSchema>;

export const ClipSchema = z
  .object({
    id: IdSchema,
    duration: DurationSchema,
    /** 从上一段接过来的实例（carry）。第一段为空数组，不是缺省。 */
    entry: z.array(InstanceIdSchema),
    exit: SeamSchema,
    cam: CamTrackSchema,
    behaviors: z.array(BehaviorSchema),
    /** 组（draw 的 layer.groups）：缺省 = 没有组。成员必须是本段里存在的实例。 */
    groups: z.array(GroupSchema).optional(),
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

    // 组：id 唯一、成员存在且不重复。成员存在性要看 behaviors ∪ entry——
    // carry 进来的实例在本段没有 appear，但它是真实存在的实例，组可以包含它。
    const known = new Set<string>([...clip.entry, ...clip.behaviors.map((behavior) => behavior.id)]);
    const groupIds = new Set<string>();
    clip.groups?.forEach((group, i) => {
      if (groupIds.has(group.id)) {
        ctx.addIssue({ code: 'custom', path: ['groups', i, 'id'], message: `组 id "${group.id}" 重复` });
      }
      groupIds.add(group.id);
      const seen = new Set<string>();
      group.ids.forEach((id, j) => {
        if (!known.has(id)) {
          ctx.addIssue({
            code: 'custom',
            path: ['groups', i, 'ids', j],
            message: `"${id}" 不在本段里（behaviors 与 entry 都没有它）：组不能引用别的段的实例`,
          });
        }
        if (seen.has(id)) {
          ctx.addIssue({ code: 'custom', path: ['groups', i, 'ids', j], message: `"${id}" 在组里出现两次` });
        }
        seen.add(id);
      });
    });
  });

export type Clip = z.infer<typeof ClipSchema>;
