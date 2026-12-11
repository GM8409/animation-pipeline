// B0b1 · validate → write(tmp) → 备份 → rename（arch-1.7 D9 / todo-1 已知坑 1）
//
// 顺序不能换：先删再写，断电就剩半个文件；rename 是这套动作里唯一的原子步骤。
// 粒度是"一整份文档"：后端不懂 clip 内部结构，它只做 schema 校验 + 整份替换（A8）。
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { schemaForFile } from '../contract/schema/index.ts';
import { validate } from '../contract/validate.ts';
import { resolveInside } from './paths.mjs';

export class WriteError extends Error {
  constructor(message, issues, status = 400) {
    super(message);
    this.name = 'WriteError';
    this.code = 'EWRITE';
    this.issues = issues;
    this.status = status;
  }
}

/** 文件内容 hash（不存在返回 null）。op 的 base 乐观锁就用它。 */
export async function hashFile(absPath) {
  if (!existsSync(absPath)) return null;
  return createHash('sha256').update(await readFile(absPath)).digest('hex');
}

/** 规范写法：2 空格缩进 + 末尾换行。存盘的字节与算 hash 的字节是同一份。 */
const serialize = (doc) => `${JSON.stringify(doc, null, 2)}\n`;

/**
 * 写一份文档。
 * @param {string} rootDir 工程根
 * @param {string} file 'project.json' | 'clips/intro.json' | 'prototypes/card/proto.json'
 * @param {unknown} doc 该文件的完整新内容（不是 patch）
 * @param {{ base?: string }} [opts] base 不传 = 无条件覆盖；传了 = 当前 hash 不匹配就拒（409）
 * @returns {Promise<{ ok: true, hash: string, bak: string | null }>}
 */
export async function writeDoc(rootDir, file, doc, opts = {}) {
  const abs = resolveInside(rootDir, file);
  const schema = schemaForFile(file);
  if (schema === undefined) {
    throw new WriteError('writer 不认识这份文档', [
      {
        path: file,
        message: 'op 只能写 project.json / clips/*.json / prototypes/*/proto.json（arch-2 E13 的文件表）',
      },
    ]);
  }

  const checked = validate(schema, doc, file);
  if (!checked.ok) throw new WriteError(`${file} 校验失败`, checked.errors);

  if (opts.base !== undefined) {
    const current = await hashFile(abs);
    if (current !== opts.base) {
      throw new WriteError(
        `${file} 已被改过，base 不匹配`,
        [
          {
            path: file,
            message: `乐观锁失败：期望 ${opts.base}，当前 ${current ?? '（文件不存在）'}。重读再写，不要覆盖别人的改动`,
          },
        ],
        409,
      );
    }
  }

  const text = serialize(checked.data);
  const hash = createHash('sha256').update(text).digest('hex');

  await mkdir(path.dirname(abs), { recursive: true });
  const tmp = `${abs}.tmp-${process.pid}-${Date.now().toString(36)}`;
  await writeFile(tmp, text, 'utf8');

  const existed = existsSync(abs);
  const bak = `${abs}.bak`;
  if (existed) await copyFile(abs, bak);
  try {
    await rename(tmp, abs);
  } catch (error) {
    await rm(tmp, { force: true });
    throw error;
  }
  return { ok: true, hash, bak: existed ? `${file}.bak` : null };
}

/**
 * 撤销一级：把 .bak 盖回去。**只有一级**——.bak 每次写覆盖，连续两次 undo 回到同一状态，这是设计不是 bug。
 * .bak 不删：删了第二次 undo 就没东西可盖，而"连续两次回到同一状态"是本批验收的一条。
 */
export async function undo(rootDir, file) {
  const abs = resolveInside(rootDir, file);
  const bak = `${abs}.bak`;
  if (!existsSync(bak)) {
    throw new WriteError('没有可撤销的版本', [
      { path: file, message: '没有 .bak：undo 只有一级，且只在这份文件被 op 写过之后才存在' },
    ]);
  }
  const tmp = `${abs}.undo-${process.pid}-${Date.now().toString(36)}`;
  await copyFile(bak, tmp);
  await rename(tmp, abs);
  return { ok: true, restored: file };
}
