// 2026-12-14 · channel：时间轴上的“非舞台轨”
//
// 剪辑页从这一版起不再有“cam 是 Clip 上的必填专用轨”。cam 只是 channel 的一种：
// 一条 channel = 一条轨（`id` + `channel` 种类 + 若干块），块是这条轨上的可拖对象。
// 字幕 / 音频 / 标注 / 遮罩后续都按同一形状加分支，**不再给 Clip 加 `subs` / `audio` 平行数组**
//（设计 §13 已拍板；平行数组会让序列化 / 撤销 / 时间轴每加一类改四遍）。
//
// 两处刻意不做的：
//   1. channel 自己不存 `at` / `dur`：它和 clip 同生共死，再存一份必然与 `clip.duration` 漂；
//      生命周期落在**块**上（`at` + 该种类自己的长度字段）。
//   2. 不存“块在轨里的下标”：下标加删即错位；`bid` 才是稳定键（与 behaviors 的 `bid` 同一条纪律）。
import { z } from 'zod';
import { BoxSchema, DurationSchema, IdSchema, SecsSchema } from './primitives.ts';

/**
 * 取景块：一个块就是一次硬切/一个插值端点（arch-3 F4）。
 *
 * `bid` 不是装饰：关键帧轨要能选中、拖动、撤销某一块，`at` 在拖时间时会变，不能当键。
 * 补块时由 `patchCam` 生成，规则是“不与同轨已有 bid 重复”。
 */
export const CamBlockSchema = z
  .object({
    bid: IdSchema,
    at: SecsSchema,
    rect: BoxSchema,
  })
  .strict();

const CamBlocksSchema = z
  .array(CamBlockSchema)
  .min(1, 'cam 至少要有一个取景块：没有取景就没有画面')
  .superRefine((blocks, ctx) => {
    const seenBid = new Map<string, number>();
    blocks.forEach((block, i) => {
      const first = seenBid.get(block.bid);
      if (first === undefined) seenBid.set(block.bid, i);
      else {
        ctx.addIssue({
          code: 'custom',
          path: [i, 'bid'],
          message: `bid 重复：与 blocks[${first}] 的 "${block.bid}" 相同（块要能被单独选中 / 撤销）`,
        });
      }
      const prev = blocks[i - 1];
      if (prev === undefined) return;
      // 不静默排序：文件里的书写顺序与求值顺序必须一致，改一个数就跳帧（B4 前置结论 4）。
      if (!(block.at > prev.at)) {
        ctx.addIssue({
          code: 'custom',
          path: [i, 'at'],
          message: `取景块的 at 必须严格递增：blocks[${i - 1}]=${prev.at} → blocks[${i}]=${block.at}`,
        });
      }
    });
  });

/** 取景 channel：`at` 之后一直用这个 rect，直到下一个块（块之间线性插值，`runtime/cam.ts`）。 */
export const CamChannelSchema = z
  .object({
    id: IdSchema,
    channel: z.literal('cam'),
    blocks: CamBlocksSchema,
  })
  .strict();

/**
 * 字幕块：`at` 起、长 `dur` 的一句话。
 *
 * 与取景块一样带 `bid`（要能选中 / 拖 / 撤销），也一样**不做静默排序**：文件里的书写顺序
 * 就是渲染顺序，两条字幕叠在同一刻时，后写的画在上面。
 *
 * `text` 允许为空串：那是"把这句话先占住、一会儿填"，比拒绝保存好用（配音稿先挂时间点）。
 */
export const TextBlockSchema = z
  .object({
    bid: IdSchema,
    at: SecsSchema,
    dur: DurationSchema,
    text: z.string(),
    /** 字号占输出高度的比例；缺省 0.055（1080 高 ≈ 59px）。 */
    size: z.number().finite().positive().max(0.4).optional(),
    /** 文字颜色；缺省白。 */
    color: z.string().min(1).optional(),
    /** 贴哪一边；缺省 bottom（字幕的常识位置）。 */
    place: z.enum(['bottom', 'middle', 'top']).optional(),
  })
  .strict();

/**
 * 字幕 channel：一条轨装整段的字幕。
 *
 * 块之间**允许重叠**（对白压旁白是真实需求），不重叠由人自己管；但 `at` 仍要严格递增，
 * 理由与取景块同一条：改一个数就跳行的事不该靠排序去糊。
 */
export const TextChannelSchema = z
  .object({
    id: IdSchema,
    channel: z.literal('text'),
    blocks: z.array(TextBlockSchema),
  })
  .strict();

/**
 * 所有 channel 的并。现在有 `cam` 与 `text` 两支，音频 / 标注按同一 `discriminatedUnion`
 * 加分支——**加分支时不许给 Clip 加平行数组**，也不许在宿主侧另写 schema（check-migrate 会抓）。
 */
export const ChannelSchema = z.discriminatedUnion('channel', [CamChannelSchema, TextChannelSchema]);

export type CamBlock = z.infer<typeof CamBlockSchema>;
export type CamChannel = z.infer<typeof CamChannelSchema>;
export type TextBlock = z.infer<typeof TextBlockSchema>;
export type TextChannel = z.infer<typeof TextChannelSchema>;
export type Channel = z.infer<typeof ChannelSchema>;
