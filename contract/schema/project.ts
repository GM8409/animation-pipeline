// B0a · Project（全字段见 arch-2 E13）
//
// 这里没有 instances：实例在文件里只是 Behavior.id 这个字符串，加一份 Instance 文档
// 等于给可丢弃缓存发权威证书（arch-2 E13 / arch-1 B8 推论 1）。
//
// B0 时这里也没有落点表，理由是"编排需要的是落点，不是实例表"。B2 补上了它，
// 但补的是**纯坐标常量表**（`marks: {id,x,y}`），不是实例：落点不引用任何实例、不随实例移动，
// 改它只影响"下一帧算在哪"，与账本无关。口径变更见 change.log #019 / #043。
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

/** 命名落点（R12）：`move i7 C4 20 -30` 里的 `C4`。世界坐标，不是屏幕坐标。 */
export const MarkSchema = z
  .object({
    id: z.string().min(1, '落点名不能为空'),
    x: z.number().finite(),
    y: z.number().finite(),
  })
  .strict();

export type Mark = z.infer<typeof MarkSchema>;

/**
 * 缺省落点：8 列 × 4 行 = 32 个，跟 draw 一致（R12）。
 *
 * 不写进 `project.json` 是故意的：这是"编辑器的网格"，不是作者的数据。
 * 作者一旦真的按 C4 排了位置，导出时才有必要把它落到文件里（B3 的 op 决定）。
 *
 * 名字用 `mark` 不用 `slot`：paint 的 `slot` 是图层分区（`body` / `hair.back` …），
 * 早已废弃（只写不读，`normalize.js` 还会删掉），同名会让下一个读代码的人先想错。
 */
export const DEFAULT_MARKS: readonly Mark[] = (() => {
  const columns = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const;
  const rows = [1, 2, 3, 4] as const;
  const marks: Mark[] = [];
  for (let r = 0; r < rows.length; r += 1) {
    for (let c = 0; c < columns.length; c += 1) {
      marks.push({
        id: `${columns[c]}${rows[r]}`,
        x: -840 + c * 240,
        y: -405 + r * 270,
      });
    }
  }
  return marks;
})();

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
    /** 命名落点；缺省用 `DEFAULT_MARKS`（32 个）。id 唯一由下面的 superRefine 判。 */
    marks: z.array(MarkSchema).optional(),
    /** 原型登记表：相对路径，顺序 = 面板顺序。磁盘扫描只用来报错，不做自动注册（arch-2 E13 第 4 条）。 */
    prototypes: z.array(RelPathSchema),
    compile: z.object({ out: z.string().min(1) }).optional(),
  })
  .strict()
  .superRefine((project, ctx) => {
    const seen = new Set<string>();
    project.marks?.forEach((mark, i) => {
      if (seen.has(mark.id)) {
        ctx.addIssue({ code: 'custom', path: ['marks', i, 'id'], message: `落点名 "${mark.id}" 重复` });
      }
      seen.add(mark.id);
    });
  });

export type Project = z.infer<typeof ProjectSchema>;
