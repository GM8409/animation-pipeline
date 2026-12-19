// B8k · 图层形状与跨字段校验（从 fig.ts 切出只为压 400 行硬线）
//
// 层是容器：`layers` 数组顺序 = 整层 z（底→顶），层内部件按 `parts` 数组顺序。
// 这一份只描述"层"与"部件归属"，不碰骨、不碰画法。
import { z } from 'zod';
import { BoxSchema, IdSchema, RelPathSchema } from './primitives.ts';

export const LayerGroupShape = z
  .object({
    id: IdSchema,
    /** 给人看的组名，默认「组合 N」；成员顺序按层内 `parts` 顺序。 */
    name: z.string().min(1).max(24),
    /** 同层成员 id；少于 2 个的组合没有意义，schema 直接拒。 */
    shapeIds: z.array(IdSchema).min(2, '组合至少 2 个实例'),
  })
  .strict();

export type LayerGroup = z.infer<typeof LayerGroupShape>;

/** 参考图层的数据：图片路径 + 原图尺寸 + 画布世界框（虚线框定的范围），可选裁切框。 */
export const RefLayerDataShape = z
  .object({
    src: RelPathSchema,
    /** 原文件名（给人看；层名仍用 layer.name）。 */
    name: z.string().min(1).optional(),
    w: z.number().int().positive('参考图宽必须为正整数'),
    h: z.number().int().positive('参考图高必须为正整数'),
    /** 图片贴到画布上的世界矩形：整张图（或 crop 区）拉伸铺满它。 */
    box: BoxSchema,
    /** 可选图像像素裁切框（缺省整张图）。 */
    crop: BoxSchema.optional(),
  })
  .strict();

export const LayerShape = z
  .object({
    id: IdSchema,
    /** 给人看的层名，缺省由界面退回 id；给空串没有意义，schema 直接拒。 */
    name: z.string().min(1).max(24).optional(),
    visible: z.boolean().optional(),
    locked: z.boolean().optional(),
    /** 整层不透明度 0–1（M3-03，抄 draw 的 `layer.opacity`）；缺省 1。
     *  只乘渲染 alpha，不动部件自己的颜色。 */
    opacity: z.number().min(0).max(1).optional(),
    /** 对象态组合：同层成员的集合；选择任一成员时由界面扩成整组。 */
    groups: z.array(LayerGroupShape).optional(),
    /** 层种类：缺省 'paint' 普通绘画层；'ref' 是参考图层（只有图片，不能放部件 / 组合）。 */
    kind: z.enum(['paint', 'ref']).optional(),
    /** 仅 kind === 'ref' 时有：参考图数据。 */
    ref: RefLayerDataShape.optional(),
  })
  .strict()
  .superRefine((layer, ctx) => {
    if (layer.kind === 'ref') {
      if (layer.ref === undefined) {
        ctx.addIssue({ code: 'custom', path: ['ref'], message: '参考图层必须带 ref（图片路径 / 尺寸 / 框）' });
      }
      if ((layer.groups ?? []).length > 0) {
        ctx.addIssue({ code: 'custom', path: ['groups'], message: '参考图层不能有组合' });
      }
    } else if (layer.ref !== undefined) {
      ctx.addIssue({ code: 'custom', path: ['kind'], message: '带 ref 的图层必须声明 kind: "ref"' });
    }
  });

export type Layer = z.infer<typeof LayerShape>;
export type RefLayerData = z.infer<typeof RefLayerDataShape>;
/** 参考图层（kind === 'ref' 且带 ref；校验后保证成立）。 */
export type RefLayer = Layer & { readonly kind: 'ref'; readonly ref: RefLayerData };

/** 只依赖 fig 文档里与层有关的字段；不把 Part 类型带进来，避免循环。 */
export interface LayerDoc {
  readonly layers?: readonly Layer[];
  readonly parts: readonly { readonly id: string; readonly layer?: string }[];
}

export interface LayerIssueCtx {
  addIssue(issue: { code: 'custom'; path: (string | number)[]; message: string }): void;
}

/** 层 id 唯一；多图层时每个部件必须选一层，引用必须存在；单层允许旧部件缺 `part.layer`。 */
export function assertLayers(proto: LayerDoc, ctx: LayerIssueCtx): void {
  const layers = proto.layers ?? [];
  const ids = new Set<string>();
  const refIds = new Set<string>();
  let paintLayers = 0;
  for (const [i, layer] of layers.entries()) {
    if (ids.has(layer.id)) {
      ctx.addIssue({ code: 'custom', path: ['layers', i, 'id'], message: `图层 id "${layer.id}" 重复` });
    }
    ids.add(layer.id);
    if (layer.kind === 'ref') {
      refIds.add(layer.id);
      if (layer.ref === undefined) ctx.addIssue({ code: 'custom', path: ['layers', i, 'ref'], message: `参考图层 "${layer.id}" 缺少 ref` });
      if ((layer.groups ?? []).length > 0) ctx.addIssue({ code: 'custom', path: ['layers', i, 'groups'], message: `参考图层 "${layer.id}" 不能有组合` });
      continue;
    }
    paintLayers += 1;
  }
  if (layers.length > 0 && paintLayers === 0) {
    ctx.addIssue({ code: 'custom', path: ['layers'], message: '至少保留一个绘画图层（全是参考图层时没有落件空间）' });
  }
  proto.parts.forEach((part, i) => {
    if (layers.length > 1 && part.layer === undefined) {
      ctx.addIssue({ code: 'custom', path: ['parts', i, 'layer'], message: '有多个图层时每个部件都必须有 layer 归属' });
    } else if (part.layer !== undefined && !ids.has(part.layer)) {
      ctx.addIssue({ code: 'custom', path: ['parts', i, 'layer'], message: `部件所属图层 "${part.layer}" 不存在` });
    } else if (part.layer !== undefined && refIds.has(part.layer)) {
      ctx.addIssue({ code: 'custom', path: ['parts', i, 'layer'], message: `部件不能归属参考图层 "${part.layer}"` });
    }
  });

  const layerOfPart = new Map(proto.parts.map((part) => [part.id, part.layer]));
  const groupIds = new Set<string>();
  const grouped = new Map<string, string>();
  layers.forEach((layer, li) => {
    (layer.groups ?? []).forEach((group, gi) => {
      const path = ['layers', li, 'groups', gi];
      if (groupIds.has(group.id)) {
        ctx.addIssue({ code: 'custom', path: [...path, 'id'], message: `组合 id "${group.id}" 重复` });
      }
      groupIds.add(group.id);
      group.shapeIds.forEach((id, si) => {
        if (!layerOfPart.has(id)) {
          ctx.addIssue({ code: 'custom', path: [...path, 'shapeIds', si], message: `组合成员 "${id}" 不存在` });
        } else if (layerOfPart.get(id) !== layer.id) {
          ctx.addIssue({ code: 'custom', path: [...path, 'shapeIds', si], message: `组合成员 "${id}" 不在本图层` });
        }
        const owner = grouped.get(id);
        if (owner !== undefined) {
          ctx.addIssue({ code: 'custom', path: [...path, 'shapeIds', si], message: `部件 "${id}" 同时属于组合 "${owner}" 与 "${group.id}"` });
        } else {
          grouped.set(id, group.id);
        }
      });
    });
  });
}
