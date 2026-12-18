// B0a · Clip（arch-2 E13 / arch-1.7 D3）
//
// exit 必填：缺省会让 B4 补一次迁移（todo-1 数据结构形状表）。
// cam 从 2026-12-14 起不再是 Clip 上的专用轨，而是 `channels` 里的一条（见 channel.ts）。
// bid 的唯一性在这里校验——存盘时不查，两条行为同 bid 会让撤销与拖块全部错位（todo-1 已知坑 3）。
import { z } from 'zod';
import { BehaviorSchema } from './behavior.ts';
import type { Behavior } from './behavior.ts';
import { ChannelSchema } from './channel.ts';
import { DurationSchema, IdSchema, InstanceIdSchema } from './primitives.ts';

/** 出口缝（arch-0 A3：缝是关系，不是段的属性；落到数据上归出边，见 arch-2 E13 第 2 条）。 */
export const SeamSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('cut') }),
  z.object({ kind: z.literal('fade'), dur: DurationSchema }),
]);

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

const ClipBaseSchema = z
  .object({
    id: IdSchema,
    duration: DurationSchema,
    /** 从上一段接过来的实例（carry）。第一段为空数组，不是缺省。 */
    entry: z.array(InstanceIdSchema),
    exit: SeamSchema,
    /**
     * 非舞台轨：cam / 字幕 / 音频 / 标注。**至少一条**，且必须恰好有一条 cam：
     * 没有取景就没有画面，而“两条 cam”会让同一帧有两个取景答案。
     * 字幕（`text`）可有可无，但有就只能有一条。
     */
    channels: z.array(ChannelSchema).min(1, 'channels 至少要有一条取景 channel'),
    behaviors: z.array(BehaviorSchema),
    /** 组（draw 的 layer.groups）：缺省 = 没有组。成员必须是本段里存在的实例。 */
    groups: z.array(GroupSchema).optional(),
    /** 存在语义版本：2 = `appear` 是存在块（dur=寿命，enter/exit 在 params 里）。旧文件缺省，读入时迁移。 */
    lifecycle: z.literal(2).optional(),
  })
  .strict()
  .superRefine((clip, ctx) => {
    // channel：id 唯一、cam 恰好一条、取景块不越出段尾。
    // “恰好一条 cam”不是洁癖：两条就是同一帧两个取景答案，camAt 只能随便挑一条。
    const channelIds = new Set<string>();
    let camCount = 0;
    let textCount = 0;
    clip.channels.forEach((channel, i) => {
      if (channelIds.has(channel.id)) {
        ctx.addIssue({ code: 'custom', path: ['channels', i, 'id'], message: `channel id "${channel.id}" 重复` });
      }
      channelIds.add(channel.id);
      if (channel.channel === 'text') {
        textCount += 1;
        // 字幕：同轨 bid 唯一、整块落在段内。
        // **不要求 at 递增**（与取景块不同）：对白压旁白、两句同时打上是真实需求，
        // 而渲染顺序就是文件顺序——允许重叠才不会让"拖到和另一块同一刻"变成一次报错。
        const seen = new Map<string, number>();
        channel.blocks.forEach((block, j) => {
          const first = seen.get(block.bid);
          if (first === undefined) seen.set(block.bid, j);
          else {
            ctx.addIssue({
              code: 'custom',
              path: ['channels', i, 'blocks', j, 'bid'],
              message: `字幕块 bid 重复：与 blocks[${first}] 的 "${block.bid}" 相同（块要能被单独选中 / 撤销）`,
            });
          }
          if (block.at + block.dur > clip.duration + 1e-9) {
            ctx.addIssue({
              code: 'custom',
              path: ['channels', i, 'blocks', j, 'dur'],
              message: `字幕块 ${block.at}+${block.dur} 超出段长 ${clip.duration}s：段外的时间不会被求值`,
            });
          }
        });
        return;
      }
      if (channel.channel !== 'cam') return;
      camCount += 1;
      channel.blocks.forEach((block, j) => {
        if (block.at > clip.duration) {
          ctx.addIssue({
            code: 'custom',
            path: ['channels', i, 'blocks', j, 'at'],
            message: `取景块 at=${block.at} 超出段长 ${clip.duration}s：段外的时间不会被求值`,
          });
        }
      });
    });
    if (camCount !== 1) {
      ctx.addIssue({
        code: 'custom',
        path: ['channels'],
        message: `必须恰好有一条 cam channel，现在有 ${camCount} 条（没有取景就没有画面）`,
      });
    }
    // 字幕至多一条：两条字幕轨会让"这段的字幕在哪"有两个答案，坞也没法决定改哪一条。
    if (textCount > 1) {
      ctx.addIssue({
        code: 'custom',
        path: ['channels'],
        message: `字幕（text）channel 至多一条，现在有 ${textCount} 条`,
      });
    }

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

export type Clip = z.infer<typeof ClipBaseSchema>;

const r4 = (value: number): number => Math.round(value * 1e4) / 1e4;
const tupleOf = (value: unknown): [number, number] | undefined =>
  Array.isArray(value) && value.length === 2 && typeof value[0] === 'number' && typeof value[1] === 'number'
    ? [value[0], value[1]]
    : undefined;
const isFadeRaw = (value: unknown): boolean =>
  value !== null &&
  typeof value === 'object' &&
  typeof (value as Record<string, unknown>).dur === 'number' &&
  Number.isFinite((value as Record<string, unknown>).dur) &&
  ((value as Record<string, unknown>).dur as number) > 0;

/**
 * 旧数据 → 存在模型（幂等）。
 *
 * 旧口径里 `appear.dur` 既是"入场淡入时长"又暗中承担"最早可见时长"，实例寿命由全部行为末尾
 * 的最大值派生，`vanish` 是游离动作。迁移口径：
 *   - `appear.dur` 改成整段存在时长（覆盖该实例全部旧行为的最晚末尾）；
 *   - 旧 `opacity` 若真的在淡入，搬进 `params.enter = { dur, opacity }`，否则直接硬出现；
 *   - 旧 `vanish` 搬进 `params.exit`（贴存在右端），并从 `behaviors` 里移除；
 *   - 越出存在区间的动作夹回存在内（旧数据里"动作比出生还早"的孤儿块也在这里被拉回来）。
 */
export function normalizeClip(clip: Clip): Clip {
  if (clip.lifecycle === 2) return clip;
  const byId = new Map<string, Behavior[]>();
  for (const behavior of clip.behaviors) {
    const list = byId.get(behavior.id);
    if (list === undefined) byId.set(behavior.id, [behavior]);
    else list.push(behavior);
  }
  const replaced = new Map<string, Behavior | null>();
  for (const [id, group] of byId) {
    const anchor = group.find((behavior) => behavior.action === 'appear');
    if (anchor === undefined) continue;
    const start = anchor.at;
    let lifeEnd = start + anchor.dur;
    for (const behavior of group) lifeEnd = Math.max(lifeEnd, behavior.at + behavior.dur);
    const lifeDur = Math.max(0.0001, r4(lifeEnd - start));
    const end = start + lifeDur;
    const raw = anchor.params as Record<string, unknown>;
    const legacyOpacity = tupleOf(raw.opacity);
    const { opacity: _legacy, ...base } = raw;
    const nextParams: Record<string, unknown> = { ...base };
    // 新形状的 enter/exit 已是正式字段，旧文件即使缺 lifecycle 标记也原样保留。
    const hasEnter = isFadeRaw(raw.enter);
    const hasExit = isFadeRaw(raw.exit);
    if (raw.enter !== undefined && !hasEnter) delete nextParams.enter;
    if (raw.exit !== undefined && !hasExit) delete nextParams.exit;
    if (!hasEnter && legacyOpacity !== undefined && legacyOpacity[0] !== legacyOpacity[1]) {
      nextParams.enter = { dur: r4(Math.min(anchor.dur, lifeDur)), opacity: legacyOpacity };
    }
    const vanishes = group.filter((behavior) => behavior.action === 'vanish').sort((a, b) => a.at - b.at);
    const vanish = vanishes[vanishes.length - 1];
    if (!hasExit && vanish !== undefined) {
      const vop = tupleOf((vanish.params as Record<string, unknown>).opacity);
      nextParams.exit = {
        dur: r4(Math.min(vanish.dur, lifeDur)),
        ...(vop === undefined ? {} : { opacity: vop }),
      };
    }
    replaced.set(anchor.bid, { ...anchor, dur: lifeDur, params: nextParams });
    for (const behavior of group) {
      if (behavior.bid === anchor.bid) continue;
      if (behavior.action === 'vanish') {
        replaced.set(behavior.bid, null);
        continue;
      }
      // 旧数据允许多个 appear？只把第一条当存在块，其余按动作夹回寿命内。
      const dur = Math.max(0.0001, r4(Math.min(behavior.dur, lifeDur)));
      const at = r4(Math.min(Math.max(behavior.at, start), Math.max(start, end - dur)));
      replaced.set(behavior.bid, at === behavior.at && dur === behavior.dur ? behavior : { ...behavior, at, dur });
    }
    void id;
  }
  const behaviors: Behavior[] = [];
  for (const behavior of clip.behaviors) {
    if (!replaced.has(behavior.bid)) {
      behaviors.push(behavior);
      continue;
    }
    const next = replaced.get(behavior.bid);
    if (next !== null && next !== undefined) behaviors.push(next);
  }
  return { ...clip, lifecycle: 2, behaviors };
}

/** 校验 + 读入迁移：任何从文件/接口进来的 clip 都是存在语义（lifecycle=2）。 */
export const ClipSchema = ClipBaseSchema.transform((clip) => normalizeClip(clip));
