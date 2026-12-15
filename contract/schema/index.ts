// B0a · 五份 schema 的汇出（arch-0 §七 / arch-2 E13 的最终名单）
//
// 只有这五份。没有 Instance（数据里只是一个 id 字符串），也没有 Action（能力声明是代码，不是文档）。
// 2026-12-15：`Baseline` 撤了——它比的是"同一份 runtime 再算一遍"的 callHash，
// 属于 draw 踩坑 6.7 那类同源自证：全绿也锁不住画面，红了也只说明"算的东西变了"。
// 本文件是**纯转发**：只有 `export ... from`，没有 import、没有逻辑。
// 这条约束不是风格——尺寸门禁靠它区分"barrel"与"一个文件什么都干"（tools/check-size.mjs）。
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
