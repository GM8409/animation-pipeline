// B1 · 原型文档：按 engine 分联合（arch-1.6 H2 / H5；arch-2 E13）
//
// 旧口径（B0a）：{ kind, engine, spec, file? } 一个扁平的 spec。
// 那个形状装不下 fig 的骨与部件，于是"骨绑素材"从第一天就无处可落——
// 拿 arch-1.6 H2 的 FigProto 跑它，spec 缺失 + bones/parts/unit 全被判多余键。
// 口径变更见 change.log #008。
import { z } from 'zod';
import { RelPathSchema } from './primitives.ts';
import { FigProtoShape, assertFig } from './fig.ts';

/**
 * 程序化原型（H5）：画法是一份工程里的脚本。
 * `spec` 是**参数默认值**，实例覆盖是浅合并（arch-1.7 D8）；图原型没有 spec，它的参数面就是骨与部件。
 */
const ScriptProtoShape = (engine: 'code' | 'host') =>
  z
    .object({
      kind: z.string().min(1, 'kind 不能为空'),
      engine: z.literal(engine),
      /** 解释本原型的脚本，相对工程根。 */
      file: RelPathSchema,
      spec: z.record(z.string(), z.unknown()).default({}),
    })
    .strict();

/**
 * 判别键是 `engine`：'fig'（工程数据）/ 'code'（工程里的脚本）/ 'host'（外部合成器）。
 * 三条分支各自 strict，所以"engine 写 fig、字段却是 code 的"会被当成多余键拒掉，而不是静默通过。
 */
export const PrototypeSchema = z
  .discriminatedUnion('engine', [
    FigProtoShape,
    ScriptProtoShape('code'),
    ScriptProtoShape('host'),
  ])
  .superRefine((proto, ctx) => {
    // 规则放在联合外层：每个分支只管自己的字段形状，跨字段的一致性只有一处。
    if (proto.engine === 'fig') assertFig(proto, ctx);
  });

export type Prototype = z.infer<typeof PrototypeSchema>;
