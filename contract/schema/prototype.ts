// B0a · Prototype（字段齐、拒多余键；语义留给 B1 / B5）
//
// 身份是所在目录名，不是文件里的一个 key：原型靠 project.prototypes 的相对路径登记（arch-2 E13）。
// 所以这里没有 id 字段——多写一个 id 就会长出第二套命名，导入时重写前缀也说不清改写谁。
import { z } from 'zod';
import { RelPathSchema } from './primitives.ts';

export const PrototypeSchema = z
  .object({
    /** 类型名：'card' | 'fig' | 'code' | 'host' | 'text' | 'media' …，语义在 B1。 */
    kind: z.string().min(1, 'kind 不能为空'),
    /** 谁能解释我（arch-2 E12.1）：'fig' 是工程数据，'code' / 'host' 要一份脚本。 */
    engine: z.enum(['fig', 'code', 'host']),
    /** 默认值；实例覆盖是浅合并，数组型键整份替换（arch-1.7 D8）。不锁内部结构。 */
    spec: z.record(z.string(), z.unknown()),
    /** 仅 engine ≠ 'fig' 时必填，指向解释本原型的脚本。 */
    file: RelPathSchema.optional(),
  })
  .strict()
  .superRefine((proto, ctx) => {
    if (proto.engine !== 'fig' && proto.file === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['file'],
        message: `engine 是 "${proto.engine}"，必须给 file（只有 'fig' 不需要脚本）`,
      });
    }
  });

export type Prototype = z.infer<typeof PrototypeSchema>;
