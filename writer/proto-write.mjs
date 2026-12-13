// 素材落盘的那两笔写与它们的撤法（P1 ⑧）。判据在 `proto-registry.mjs`，这里只碰磁盘。
import { existsSync } from 'node:fs';
import { readdir, rm } from 'node:fs/promises';
import { writeDoc } from './write.mjs';
import { ProjectOpError } from './op-error.mjs';
import { checkProject, fileOf } from './proto-registry.mjs';

/** 目标目录"有内容就不碰"：覆盖别人的东西不可撤销。 */
export async function assertDirFree(dir) {
  if (existsSync(dir) && (await readdir(dir)).length > 0) {
    throw new ProjectOpError('目标目录不是空的', [{ path: dir, message: '同名目录已有内容：不覆盖别人的东西' }], 409);
  }
}

/**
 * 素材落盘：`proto.json` → `project.json`，失败把 `dir` 整个删掉再抛。
 *
 * 宁可什么都没有，也不留"存在但未登记"的目录。调用方负责先把目录准备好
 * （新建 / cp 过来 / 已存在），这里只写与回滚。
 */
export async function commitProto(root, { kind, doc, project, dir }) {
  try {
    await writeDoc(root, fileOf(kind), doc);
    await writeDoc(root, 'project.json', checkProject(project));
  } catch (error) {
    await rm(dir, { recursive: true, force: true });
    throw error;
  }
}
