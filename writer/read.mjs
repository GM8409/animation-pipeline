// B0b1 · 读 + 校验，失败带字段路径（arch-1.7 D9 的 GET /scene）
//
// 读完是"整份工程进内存"，但内存只活一次请求：后端不缓存（A8），下次请求重新读、重新校验。
import { existsSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { ClipSchema, ProjectSchema, PrototypeSchema } from '../contract/schema/index.ts';
import { checkPrototypeRegistry } from '../contract/registry.ts';
import { legacyClipHint } from '../contract/legacy.ts';
import { validate } from '../contract/validate.ts';
import { PathError, resolveInside } from './paths.mjs';

export class ReadError extends Error {
  constructor(message, issues) {
    super(message);
    this.name = 'ReadError';
    this.code = 'EREAD';
    this.issues = issues;
  }
}

/** 磁盘上真实存在的 proto.json（'prototypes/<name>/proto.json'，排序后返回）。目录不在 = 空表，不报错。 */
export async function scanPrototypes(rootDir) {
  const dir = resolveInside(rootDir, 'prototypes');
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  return entries
    .filter((entry) => entry.isDirectory())
    .filter((entry) => existsSync(path.join(dir, entry.name, 'proto.json')))
    .map((entry) => `prototypes/${entry.name}/proto.json`)
    .sort();
}

async function readJson(rootDir, file, hashes) {
  const abs = resolveInside(rootDir, file);
  let bytes;
  try {
    bytes = await readFile(abs);
  } catch (error) {
    const reason = error.code === 'ENOENT' ? '文件不存在' : String(error.code ?? error.message);
    throw new ReadError(`读不到 ${file}`, [{ path: file, message: `读不到：${reason}` }]);
  }
  // hash 算在**磁盘字节**上：`write.mjs` 的 `hashFile` 也是 Buffer，两边必须同一口径，
  // 否则 `/scene` 给的 base 与 `/op` 校验的 base 永远不相等（差一个解码）。
  if (hashes !== undefined) hashes[file] = createHash('sha256').update(bytes).digest('hex');
  const text = bytes.toString('utf8');
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new ReadError(`不是合法 JSON：${file}`, [
      { path: file, message: `不是合法 JSON：${error.message}` },
    ]);
  }
}

function parseOrThrow(schema, doc, file) {
  const result = validate(schema, doc, file);
  if (!result.ok) throw new ReadError(`${file} 校验失败`, result.errors);
  return result.data;
}

/**
 * 读整份工程：project.json → 登记表 ↔ 磁盘 → 每个 clip → 每个原型。
 * 顺序是刻意的：先验登记表，再读 clip，否则一个删掉的原型会在半边读完之后才炸。
 * @returns {Promise<{
 *   project: import('../contract/schema/index.ts').Project,
 *   clips: import('../contract/schema/index.ts').Clip[],
 *   prototypes: { path: string, proto: import('../contract/schema/index.ts').Prototype }[],
 *   hashes: Record<string, string>,
 * }>}
 */
export async function readProject(rootDir) {
  /** @type {Record<string, string>} */
  const hashes = {};
  const project = parseOrThrow(ProjectSchema, await readJson(rootDir, 'project.json', hashes), 'project.json');

  const found = await scanPrototypes(rootDir);
  const registryIssues = checkPrototypeRegistry(project.prototypes, found);
  if (registryIssues.length > 0) {
    throw new ReadError('原型登记表与磁盘不一致', registryIssues);
  }

  /** @type {object[]} */
  const clips = [];
  const seen = new Set();
  for (const [i, slot] of project.clips.entries()) {
    const raw = await readJson(rootDir, slot.file, hashes);
    // 旧契约（根上有 `cam`）先给一句能执行的提示，别让人对着一串 zod 错猜（debt: schema-v1-unbumped）。
    const legacy = legacyClipHint(raw);
    if (legacy !== null) throw new ReadError(`${slot.file} 是旧契约的片子`, [{ path: slot.file, message: legacy }]);
    const clip = parseOrThrow(ClipSchema, raw, slot.file);
    if (clip.id !== slot.clip) {
      throw new ReadError(`clip id 与表里不一致：${slot.file}`, [
        {
          path: `project.json → clips[${i}].clip`,
          message: `表里写 "${slot.clip}"，${slot.file} 里是 "${clip.id}"`,
        },
      ]);
    }
    if (seen.has(clip.id)) {
      throw new ReadError(`clip id 重复：${clip.id}`, [
        { path: `project.json → clips[${i}].clip`, message: `同一部片里出现两次 "${clip.id}"` },
      ]);
    }
    seen.add(clip.id);
    clips.push(clip);
  }

  const prototypes = [];
  for (const file of project.prototypes) {
    const proto = parseOrThrow(PrototypeSchema, await readJson(rootDir, file, hashes), file);
    prototypes.push({ path: file, proto });
  }

  return { project, clips, prototypes, hashes };
}
