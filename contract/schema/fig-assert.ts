// B8l · fig 的跨字段校验（从 `fig.ts` 切出来的：schema 文件顶到 400 行硬线）
//
// 这些不是"约定"：一旦放过，`fig-frames` / `fig-skin` 会拿到无法解释的输入
// （父骨在后、part 指向不存在的骨、权重表长度与点集对不上）。
// 单文件只管"合法长什么样"，所以校验与 shape 定义分开放；仍然在 contract/schema 下。
import type { FigProto, Part } from './fig.ts';
import { assertLayers } from './fig-layer.ts';

/** 给 superRefine 用的最小上下文，不依赖 zod 的内部类型。 */
export interface RefineCtx {
  addIssue(issue: { code: 'custom'; path: (string | number)[]; message: string }): void;
}

/** 有显式点集时，`box` 只能是派生缓存：它必须就是这组点的包围盒。 */
function assertPartBox(part: Part, index: number, ctx: RefineCtx): void {
  if (part.paint.type !== 'shape' || part.paint.points === undefined) return;
  const xs = part.paint.points.map(([x]) => x);
  const ys = part.paint.points.map(([, y]) => y);
  const bounded = {
    x: Math.min(...xs),
    y: Math.min(...ys),
    w: Math.max(...xs) - Math.min(...xs),
    h: Math.max(...ys) - Math.min(...ys),
  };
  const near = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-6;
  if (near(part.box.x, bounded.x) && near(part.box.y, bounded.y) && near(part.box.w, bounded.w) && near(part.box.h, bounded.h)) {
    return;
  }
  ctx.addIssue({
    code: 'custom',
    path: ['parts', index, 'box'],
    message: `box 必须等于 points 的包围盒：points 是 ${JSON.stringify(bounded)}，box 是 ${JSON.stringify(part.box)}`,
  });
}

/** 一个部件的绑定 / 权重：关系里的骨必须存在，权重表必须与点集同长并归一。 */
function assertPartWeights(part: Part, index: number, boneIds: ReadonlySet<string>, ctx: RefineCtx): void {
  const binds = part.binds ?? [];
  const seenBinds = new Set<string>();
  binds.forEach((bone, j) => {
    if (!boneIds.has(bone)) {
      ctx.addIssue({ code: 'custom', path: ['parts', index, 'binds', j], message: `绑定骨 "${bone}" 不存在` });
    }
    if (seenBinds.has(bone)) {
      ctx.addIssue({ code: 'custom', path: ['parts', index, 'binds', j], message: `绑定骨 "${bone}" 重复` });
    }
    seenBinds.add(bone);
  });
  if (part.wts === undefined) {
    if (part.paint.type === 'shape' && part.paint.points !== undefined && binds.length > 1) {
      ctx.addIssue({
        code: 'custom',
        path: ['parts', index, 'wts'],
        message: '多根绑定骨必须写 wts：否则每个点该跟哪几根骨、各几成没有答案',
      });
    }
    return;
  }
  const points = part.paint.type === 'shape' ? part.paint.points : undefined;
  if (points === undefined) {
    ctx.addIssue({
      code: 'custom',
      path: ['parts', index, 'wts'],
      message: 'wts 需要显式 points：没有点集就没有可索引的权重表',
    });
    return;
  }
  if (part.wts.length !== points.length) {
    ctx.addIssue({
      code: 'custom',
      path: ['parts', index, 'wts'],
      message: `wts 长度必须等于 points（${part.wts.length} ≠ ${points.length}）`,
    });
  }
  part.wts.forEach((weights, j) => {
    if (weights === null) return;
    let sum = 0;
    weights.forEach((weight, k) => {
      sum += weight.w;
      if (!boneIds.has(weight.bone)) {
        ctx.addIssue({
          code: 'custom',
          path: ['parts', index, 'wts', j, k, 'bone'],
          message: `权重骨 "${weight.bone}" 不存在`,
        });
      }
      if (!seenBinds.has(weight.bone)) {
        ctx.addIssue({
          code: 'custom',
          path: ['parts', index, 'wts', j, k, 'bone'],
          message: `权重骨 "${weight.bone}" 不在 binds 里：先建立关系，再写权重`,
        });
      }
    });
    if (Math.abs(sum - 1) > 1e-3) {
      ctx.addIssue({
        code: 'custom',
        path: ['parts', index, 'wts', j],
        message: `每点权重之和必须归一到 1，收到 ${sum}`,
      });
    }
  });
}

/**
 * H2.2 的跨字段校验。父在子前、id 不重复、绑定骨存在、权重表与点集对齐。
 *
 * **口径变更（B8d1，2026-12-11）**：旧口径是"根骨只能有一根，且必须是 bones[0]"。
 * 废掉的理由是 draw 的换父骨支持"回根"——一个素材可以是多棵独立的骨架（森林）。
 */
export function assertFig(proto: FigProto, ctx: RefineCtx): void {
  const boneIds = new Set<string>();
  proto.bones.forEach((bone, i) => {
    if (i === 0) {
      if (bone.parent !== null) {
        ctx.addIssue({ code: 'custom', path: ['bones', 0, 'parent'], message: '第一根骨必须是根骨（parent 为 null）' });
      }
    } else if (bone.parent !== null && !boneIds.has(bone.parent)) {
      ctx.addIssue({
        code: 'custom',
        path: ['bones', i, 'parent'],
        message: `父骨 "${bone.parent}" 必须排在它前面（骨按根到叶的顺序写）`,
      });
    }
    if (boneIds.has(bone.id)) {
      ctx.addIssue({ code: 'custom', path: ['bones', i, 'id'], message: `骨 id "${bone.id}" 重复` });
    }
    if (bone.id.includes(':')) {
      ctx.addIssue({
        code: 'custom',
        path: ['bones', i, 'id'],
        message: `骨 id "${bone.id}" 不许含 ":"：能力名是 "pose:<骨 id>"，冒号会让人分不清边界`,
      });
    }
    boneIds.add(bone.id);
  });

  const partIds = new Set<string>();
  assertLayers(proto, ctx);
  proto.parts.forEach((part, i) => {
    if (part.bone !== undefined && !boneIds.has(part.bone)) {
      ctx.addIssue({ code: 'custom', path: ['parts', i, 'bone'], message: `部件挂的骨 "${part.bone}" 不存在` });
    }
    assertPartWeights(part, i, boneIds, ctx);
    if (partIds.has(part.id)) {
      ctx.addIssue({ code: 'custom', path: ['parts', i, 'id'], message: `部件 id "${part.id}" 重复` });
    }
    partIds.add(part.id);
    assertPartBox(part, i, ctx);
  });

  const socketIds = new Set<string>();
  for (const [i, socket] of (proto.sockets ?? []).entries()) {
    if (!boneIds.has(socket.bone)) {
      ctx.addIssue({ code: 'custom', path: ['sockets', i, 'bone'], message: `挂点所在的骨 "${socket.bone}" 不存在` });
    }
    if (socketIds.has(socket.id)) {
      ctx.addIssue({ code: 'custom', path: ['sockets', i, 'id'], message: `挂点 id "${socket.id}" 重复` });
    }
    socketIds.add(socket.id);
  }
}
