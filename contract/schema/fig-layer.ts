// B8k · 图层形状与跨字段校验（从 fig.ts 切出只为压 400 行硬线）
//
// 层是容器：`layers` 数组顺序 = 整层 z（底→顶），层内部件按 `parts` 数组顺序。
// 这一份只描述"层"与"部件归属"，不碰骨、不碰画法。
import { z } from 'zod';
import { IdSchema } from './primitives.ts';

export const LayerShape = z
  .object({
    id: IdSchema,
    /** 给人看的层名，缺省由界面退回 id；给空串没有意义，schema 直接拒。 */
    name: z.string().min(1).max(24).optional(),
    visible: z.boolean().optional(),
    locked: z.boolean().optional(),
  })
  .strict();

export type Layer = z.infer<typeof LayerShape>;

/** 只依赖 fig 文档里与层有关的字段；不把 Part 类型带进来，避免循环。 */
export interface LayerDoc {
  readonly layers?: readonly Layer[];
  readonly parts: readonly { readonly id: string; readonly layer?: string }[];
}

export interface LayerIssueCtx {
  addIssue(issue: { code: 'custom'; path: (string | number)[]; message: string }): void;
}

/** 层 id 唯一；有真实层时每个部件必须选一层，且引用必须存在。 */
export function assertLayers(proto: LayerDoc, ctx: LayerIssueCtx): void {
  const layers = proto.layers ?? [];
  const ids = new Set<string>();
  for (const [i, layer] of layers.entries()) {
    if (ids.has(layer.id)) {
      ctx.addIssue({ code: 'custom', path: ['layers', i, 'id'], message: `图层 id "${layer.id}" 重复` });
    }
    ids.add(layer.id);
  }
  proto.parts.forEach((part, i) => {
    if (layers.length > 0 && part.layer === undefined) {
      ctx.addIssue({ code: 'custom', path: ['parts', i, 'layer'], message: '有 layers 时每个部件都必须有 layer 归属' });
    } else if (part.layer !== undefined && !ids.has(part.layer)) {
      ctx.addIssue({ code: 'custom', path: ['parts', i, 'layer'], message: `部件所属图层 "${part.layer}" 不存在` });
    }
  });
}
