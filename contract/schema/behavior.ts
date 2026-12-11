// B0a · Behavior（内嵌于 Clip，arch-2 E13 / arch-1.7 D3）
//
// 一条行为 = 一个时间块：at 起点 + dur 宽度。数据里没有"绑在拍子上"这种字段（arch-2 E11）。
// params 由该 action 自己的 schema 校验，所以这里**不锁内部结构**：只要求它是一份对象，
// 多余的键一律放行（arch-0 A14.1 禁的是"万能字段"，不是"动词自有参数"）。
import { z } from 'zod';
import { DurationSchema, IdSchema, InstanceIdSchema, SecsSchema } from './primitives.ts';

export const BehaviorSchema = z
  .object({
    /** 行为自己的 id：撤销粒度的一条、拖块的稳定 key。clip 内唯一，由 ClipSchema 校验。 */
    bid: IdSchema,
    /** 作用在谁身上。实例在文件里的全部痕迹就是这个字符串（arch-2 E13：没有 Instance 文档）。 */
    id: InstanceIdSchema,
    /** 动词名。合法性由原型的 capabilities 判（B1），此处只挡空串，不做枚举。 */
    action: z.string().min(1, 'action 不能为空'),
    at: SecsSchema,
    dur: DurationSchema,
    params: z.record(z.string(), z.unknown()),
  })
  .strict();

export type Behavior = z.infer<typeof BehaviorSchema>;
