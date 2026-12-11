// B1a2 · "键集合由数据决定"的对象 schema（动作参数、程序化原型的实例参数）
//
// 为什么放在 contract：契约只能有一份（arch-2 A14.2）。`code.js` 的作者声明了
// `spec: { arms, len }`，那么实例参数就只认这两个键——写错键当场红，而不是静默忽略，
// 也不是让 runtime 自己捏一个 schema（tools/check-migrate.mjs 守着这条）。
import { z } from 'zod';
import type { ZodType } from 'zod';

const empty = (): ZodType<Record<string, unknown>> => z.object({}).strict();

/**
 * 只认 `keys` 这几个键的对象 schema。
 *
 * 值一律 `unknown`：参数是不是纯数据，由加载期那份 `assertPlainData` 判（它是树，schema 表达不了）。
 * 这里只钉"有哪几个键"——那是作者在代码里声明过的事实。
 */
export function recordOf(keys: readonly string[]): ZodType<Record<string, unknown>> {
  if (keys.length === 0) return empty();
  const shape: Record<string, ZodType> = {};
  for (const key of keys) shape[key] = z.unknown();
  return z.object(shape).strict();
}
