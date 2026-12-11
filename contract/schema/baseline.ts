// B0a · Baseline（字段齐、拒多余键；基线网在 B5 才真跑）
//
// 不是工程文件：放在 tests/baseline/，只被基线网读（arch-2 E13 五份 schema 表）。
// 存 callHash 不存像素——这是把确定性边界画在我们能控制的一侧（arch-1.7 D10）。
import { z } from 'zod';
import { IdSchema, SecsSchema } from './primitives.ts';

export const BaselineSchema = z
  .object({
    clip: IdSchema,
    frames: z.array(
      z.object({
        t: SecsSchema,
        callHash: z.string().min(1, 'callHash 不能为空'),
      }),
    ),
  })
  .strict();

export type Baseline = z.infer<typeof BaselineSchema>;
