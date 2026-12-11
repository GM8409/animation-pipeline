// B0a · 五份 schema 的汇出 + 「哪份文件是哪份文档」的映射（arch-2 E13「落在哪」那一列）
//
// 只有这五份。没有 Instance（数据里只是一个 id 字符串），也没有 Action（能力声明是代码，不是文档）。
// 映射放在 contract 而不是 writer：文件与文档的对应关系是契约的一部分，writer 只照着查表。
import type { ZodType } from 'zod';
import { BaselineSchema, type Baseline } from './baseline.ts';
import { BeatMapSchema, ProjectSchema, type Project } from './project.ts';
import { BehaviorSchema, type Behavior } from './behavior.ts';
import { CamTrackSchema, ClipSchema, SeamSchema, type Clip } from './clip.ts';
import { PrototypeSchema, type Prototype } from './prototype.ts';
import {
  BoxSchema,
  DurationSchema,
  IdSchema,
  InstanceIdSchema,
  RelPathSchema,
  SecsSchema,
} from './primitives.ts';

export {
  BaselineSchema,
  BeatMapSchema,
  BehaviorSchema,
  BoxSchema,
  CamTrackSchema,
  ClipSchema,
  DurationSchema,
  IdSchema,
  InstanceIdSchema,
  ProjectSchema,
  PrototypeSchema,
  RelPathSchema,
  SeamSchema,
  SecsSchema,
};
export type { Baseline, Behavior, Clip, Project, Prototype };

const CLIP_FILE = /^clips\/[^/]+\.json$/;
const PROTO_FILE = /^prototypes\/[^/]+\/proto\.json$/;

/**
 * 文件相对路径 → 该文件的 schema。不认识的路径返回 undefined（writer 据此拒绝写）。
 * Baseline 不在表里：它不是工程文件，不走 op 通道（arch-2 E13）。
 */
export function schemaForFile(file: string): ZodType<unknown> | undefined {
  const rel = file.replace(/\\/g, '/');
  if (rel === 'project.json') return ProjectSchema;
  if (CLIP_FILE.test(rel)) return ClipSchema;
  if (PROTO_FILE.test(rel)) return PrototypeSchema;
  return undefined;
}
