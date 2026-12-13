// B0a · 五份 schema 的汇出（arch-0 §七 / arch-2 E13 的最终名单）
//
// 只有这五份。没有 Instance（数据里只是一个 id 字符串），也没有 Action（能力声明是代码，不是文档）。
// 本文件是**纯转发**：只有 `export ... from`，没有 import、没有逻辑。
// 这条约束不是风格——尺寸门禁靠它区分"barrel"与"一个文件什么都干"（tools/check-size.mjs）。
export { BaselineSchema } from './baseline.ts';
export type { Baseline } from './baseline.ts';
export { BeatMapSchema, ProjectSchema, RefSchema } from './project.ts';
export type { Project, ProjectRef } from './project.ts';
export { BehaviorSchema } from './behavior.ts';
export type { Behavior } from './behavior.ts';
export { ClipSchema, SeamSchema } from './clip.ts';
export type { Clip } from './clip.ts';
export { CamBlockSchema, CamChannelSchema, ChannelSchema } from './channel.ts';
export type { CamBlock, CamChannel, Channel } from './channel.ts';
export { PrototypeSchema } from './prototype.ts';
export type { Prototype } from './prototype.ts';
export type { Bone, FigProto, Paint, Part, Socket } from './fig.ts';
export { schemaForFile } from './for-file.ts';
export {
  BoxSchema,
  DurationSchema,
  IdSchema,
  InstanceIdSchema,
  RelPathSchema,
  SecsSchema,
} from './primitives.ts';
