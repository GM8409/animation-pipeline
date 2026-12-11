// B0a · Project（全字段见 arch-2 E13）
//
// 这里没有 instances，也没有"顺手加一个 slots"：实例在文件里只是 Behavior.id 这个字符串，
// 加一份 Instance/slots 文档等于给可丢弃缓存发权威证书（arch-2 E13 / arch-1 B8 推论 1）。
import { z } from 'zod';
import { SCHEMA_VERSION } from '../version.ts';
import { IdSchema, RelPathSchema, SecsSchema } from './primitives.ts';

/** 拍子表（arch-2 E11）：整部片一份，不进 clip；渲染器根本不知道有它。 */
export const BeatMapSchema = z.object({
  bpm: z.number().finite().positive().optional(),
  beats: z.array(
    z.object({
      at: SecsSchema,
      intent: z.enum(['gap', 'conclusion', 'contrast']).optional(),
      note: z.string().optional(),
    }),
  ),
});

export const ProjectSchema = z
  .object({
    version: z.literal(SCHEMA_VERSION),
    id: IdSchema,
    title: z.string().min(1, 'title 不能为空'),
    /** 顺序即播放顺序；一部片可含多段，但只有一个片子（arch-2 E12.2 单片）。 */
    clips: z.array(z.object({ clip: IdSchema, file: RelPathSchema })),
    /** 输出像素，与视口无关（arch-3 F2）。 */
    output: z.object({
      w: z.number().int('w 必须是整数像素').positive(),
      h: z.number().int('h 必须是整数像素').positive(),
    }),
    /** 取景宽高比与是否锁定（arch-3 F4）。放工程一级：换一段不改画幅。 */
    framing: z.object({ aspect: z.number().finite().positive(), lock: z.boolean() }),
    beats: BeatMapSchema.optional(),
    background: z.string().min(1).optional(),
    /** 原型登记表：相对路径，顺序 = 面板顺序。磁盘扫描只用来报错，不做自动注册（arch-2 E13 第 4 条）。 */
    prototypes: z.array(RelPathSchema),
    compile: z.object({ out: z.string().min(1) }).optional(),
  })
  .strict();

export type Project = z.infer<typeof ProjectSchema>;
