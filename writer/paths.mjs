// B0b1 · realpath 白名单：拒绝对路径 / '..' / 越界软链（arch-5 I9 第 5 条）
//
// 基准是**解析后的 root**：先 realpath 根，再比 realpath 后的实际落点。
// 只比字符串路径挡不住软链——一个指向仓库外的 junction 就是任意文件读写。
// 本文件不 import contract，也不 import tools（A10：writer 只依赖 contract），越界判据自持。
import { existsSync, realpathSync } from 'node:fs';
import path from 'node:path';

export class PathError extends Error {
  constructor(message, rel) {
    super(message);
    this.name = 'PathError';
    this.code = 'EPATH';
    this.rel = rel;
  }
}

/** root 必须是已存在的目录；返回 realpath 后的绝对路径（每次调用都重算，后端不缓存根）。 */
export function realRoot(rootDir) {
  const abs = path.resolve(rootDir);
  if (!existsSync(abs)) throw new PathError(`工程根不存在：${abs}`, abs);
  return realpathSync(abs);
}

/**
 * 工程根：realpath 之后必须落在 fsRoot 之内（arch-5 I9 第 3 条）。
 * 每个请求都过一次——根可换，但"可换"不等于"后端存根"。
 */
export function resolveRootWithin(rootDir, fsRoot) {
  const root = realRoot(rootDir);
  const base = realRoot(fsRoot);
  if (!isInside(root, base)) {
    throw new PathError(`工程根必须在 --fs-root 之内：${root} 不在 ${base} 下`, String(rootDir));
  }
  return root;
}

export const isInside = (child, parent) => {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
};

/** 最近的已存在祖先（新文件还没落盘时，要判它将要落在哪）。 */
function nearestExisting(abs) {
  let probe = abs;
  while (!existsSync(probe)) {
    const parent = path.dirname(probe);
    if (parent === probe) break;
    probe = parent;
  }
  return probe;
}

/**
 * 相对路径 → 工程内的绝对路径。任何越界都抛 PathError（不是返回 null：调用方没有"继续"这个选项）。
 * @param {string} rootDir 工程根
 * @param {string} relPath 'project.json' | 'clips/intro.json'（分隔符两种都收）
 */
export function resolveInside(rootDir, relPath) {
  if (typeof relPath !== 'string' || relPath.trim() === '') {
    throw new PathError('path 必须是非空字符串', String(relPath));
  }
  const raw = relPath.replace(/\\/g, '/');
  if (path.isAbsolute(relPath) || /^[A-Za-z]:/.test(relPath) || raw.startsWith('/')) {
    throw new PathError(`不许绝对路径：${relPath}`, relPath);
  }
  if (raw.split('/').includes('..')) {
    throw new PathError(`不许 '..' 出工程：${relPath}`, relPath);
  }

  const root = realRoot(rootDir);
  const abs = path.resolve(root, raw);
  if (abs === root) throw new PathError(`path 不能是工程根本身：${relPath}`, relPath);
  if (!isInside(abs, root)) throw new PathError(`越界：${relPath} 不在工程根内`, relPath);

  // 软链：判"最近的已存在祖先"真实落在哪——新文件也要被判，因为它会写进那个目录
  const realAncestor = realpathSync(nearestExisting(abs));
  if (!isInside(realAncestor, root)) {
    throw new PathError(`越界：${relPath} 经软链落到了工程根外（${realAncestor}）`, relPath);
  }
  return abs;
}

/** 绝对路径 → 工程内相对路径（正斜杠）。给报错与 .bak 命名用。 */
export function toRel(rootDir, absPath) {
  const rel = path.relative(realRoot(rootDir), absPath);
  return rel.split(path.sep).join('/');
}

/**
 * 工程层的路径：**允许绝对路径**（界面选的目录就是绝对的），但必须落在 base 之内。
 * 与 resolveInside 的分工：文档路径只收相对（op 不该知道盘符），工程层路径收绝对（选目录）。
 */
export function resolveWithin(baseDir, targetPath) {
  if (typeof targetPath !== 'string' || targetPath.trim() === '') {
    throw new PathError('path 必须是非空字符串', String(targetPath));
  }
  const base = realRoot(baseDir);
  const abs = path.isAbsolute(targetPath) ? path.resolve(targetPath) : path.resolve(base, targetPath);
  if (!isInside(abs, base)) throw new PathError(`越界：${targetPath} 不在 ${base} 之内`, targetPath);
  if (abs === base) return base;
  const realAncestor = realpathSync(nearestExisting(abs));
  if (!isInside(realAncestor, base)) {
    throw new PathError(`越界：${targetPath} 经软链落到了 ${base} 之外（${realAncestor}）`, targetPath);
  }
  return abs;
}
