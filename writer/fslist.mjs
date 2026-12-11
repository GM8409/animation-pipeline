// B0b2 · 工程层 GET /fs：只读列目录，受 --fs-root 约束（arch-5 I9 第 6 / 7 条）
//
// 三条硬约束：realpath + 在 fs-root 内、不缓存、**不返回文件内容**。
// 列表只回答两件界面要问的事："这个目录是不是工程"、"哪个子目录是工程"。
import { existsSync } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { PathError, resolveWithin } from './paths.mjs';

/**
 * @param {string} targetPath 目录（绝对路径，或相对 fsRoot）
 * @param {string} fsRoot 边界（--fs-root）
 * @returns {Promise<{ path: string, parent: string | null, isProject: boolean, canInit: boolean,
 *   entries: { name: string, hasProject: boolean }[] }>}
 */
export async function listDir(targetPath, fsRoot) {
  const abs = resolveWithin(fsRoot, targetPath);

  let info;
  try {
    info = await stat(abs);
  } catch {
    throw new PathError(`目录不存在：${abs}`, String(targetPath));
  }
  if (!info.isDirectory()) throw new PathError(`不是目录：${abs}`, String(targetPath));

  const dirents = await readdir(abs, { withFileTypes: true });
  const entries = dirents
    .filter((entry) => entry.isDirectory())
    .map((entry) => ({
      name: entry.name,
      hasProject: existsSync(path.join(abs, entry.name, 'project.json')),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const parent = path.dirname(abs);
  return {
    path: abs,
    // 到盘根就没有父目录；界面据此禁掉"上一级"，而不是造一个会被 400 拒掉的路径
    parent: parent === abs ? null : parent,
    isProject: existsSync(path.join(abs, 'project.json')),
    canInit: dirents.length === 0,
    entries,
  };
}
