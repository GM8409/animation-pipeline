// B0a / B0c · 「哪份文件是哪份文档」（arch-2 E13「落在哪」那一列）
//
// 映射放在 contract 而不是 writer：文件与文档的对应关系是契约的一部分，writer 只照着查表。
// 单独成一个文件是为了让 index.ts 保持纯转发——barrel 的导出豁免只对"没有逻辑的转发"成立。
import type { ZodType } from 'zod';
import { ClipCoreSchema } from './clip-core.ts';
import { ProjectSchema } from './project.ts';
import { PrototypeSchema } from './prototype.ts';

const CLIP_FILE = /^clips\/[^/]+\.json$/;
const PROTO_FILE = /^prototypes\/[^/]+\/proto\.json$/;

/**
 * 文件相对路径 → 该文件的 schema。不认识的路径返回 undefined（writer 据此拒绝写）。
 * 只有工程里的这三类（arch-2 E13）；测试夹具、基线表都不是工程文件，不走 op 通道。
 */
export function schemaForFile(file: string): ZodType<unknown> | undefined {
  const rel = file.replace(/\\/g, '/');
  if (rel === 'project.json') return ProjectSchema;
  if (CLIP_FILE.test(rel)) return ClipCoreSchema;
  if (PROTO_FILE.test(rel)) return PrototypeSchema;
  return undefined;
}