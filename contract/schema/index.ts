// B0a · 五份 schema 的汇出（arch-0 §七 / arch-2 E13 的最终名单）
//
// 只有这五份。没有 Instance（数据里只是一个 id 字符串），也没有 Action（能力声明是代码，不是文档）。
export { ProjectSchema, BeatMapSchema, type Project } from './project';
export { ClipSchema, SeamSchema, CamTrackSchema, type Clip } from './clip';
export { BehaviorSchema, type Behavior } from './behavior';
export { PrototypeSchema, type Prototype } from './prototype';
export { BaselineSchema, type Baseline } from './baseline';
export {
  BoxSchema,
  DurationSchema,
  IdSchema,
  InstanceIdSchema,
  RelPathSchema,
  SecsSchema,
} from './primitives';
