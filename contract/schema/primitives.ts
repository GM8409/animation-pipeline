// B0a · 五份 schema 共用的标量（arch-0 A9：contract 只许 import zod）
//
// 这里的每一条都是"存进文件里的最小判定"，不是业务规则：
// 业务规则（动作怎么解释、原型能力表）在 runtime / 原型里，schema 不该知道。
import { z } from 'zod';

/**
 * id：不许空串、不许空白字符。
 * 空格进 id 会让"撤销键 / 行为键 / 文件名"三处同时歧义（R25 同型坑：文件按 id 命名，改名不报错）。
 */
export const IdSchema = z
  .string()
  .min(1, 'id 不能为空串')
  .regex(/^\S+$/, 'id 不能包含空白字符');

/** 实例 id：层级用 ':' 分隔（'A' | 'A:cell:2' | 'A:head'，arch-1.7 D3）。规则与普通 id 相同。 */
export const InstanceIdSchema = IdSchema;

/**
 * 素材名 = `prototypes/` 下的**一层目录名**（M4-01～03 的复制 / 改名都拿它当 key）。
 *
 * 不能复用 `IdSchema`：它禁空白，而 draw 的副本标签就是"名字 + ' 副本'"（合法名）；
 * 反过来它放行 `a/b`，那会让 `prototypes/<kind>/` 悄悄变成两层目录。
 */
export const ProtoKindSchema = z
  .string()
  .min(1, '素材名不能为空串')
  .refine((kind) => kind.trim() === kind, '素材名不能首尾带空格')
  .refine((kind) => kind !== '.' && kind !== '..', "素材名不能是 '.' 或 '..'")
  .refine((kind) => !/[\\/\u0000-\u001f]/.test(kind), '素材名不能含 / 或 \\，也不能含控制符');

/** 秒：自然时间（arch-2 E11），只认有限、非负的数。 */
export const SecsSchema = z.number().finite().nonnegative('时间不能为负');

/** 时长：必须 > 0。0 宽度的行为块等于点，拖块的端点重合，撤销粒度也退化。 */
export const DurationSchema = z.number().finite().positive('时长必须大于 0');

/** 世界坐标矩形（arch-1.7 D3 的 Box）：宽高必须为正，否则取景换算会出负比例。 */
export const BoxSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  w: z.number().finite().positive('box.w 必须大于 0'),
  h: z.number().finite().positive('box.h 必须大于 0'),
});

/**
 * 工程内相对路径：拒绝绝对路径与 '..'。
 * 真正的白名单在 writer/paths.mjs（realpath 后的 root），这一条只挡"一眼就知道出工程"的值，
 * 让 schema 负例能独立成立，不依赖磁盘（B0b 才碰 fs）。
 */
export const RelPathSchema = z
  .string()
  .min(1, '路径不能为空')
  .refine((p) => !/^([/\\]|[A-Za-z]:)/.test(p), '必须是工程内的相对路径，不能是绝对路径')
  .refine((p) => !p.split(/[\\/]/).includes('..'), "路径不能包含 '..'");
