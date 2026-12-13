// tools/project.mjs —— 工程根的唯一真源（arch-5 I9）
//
// 三个消费者：writer/server.mjs、vite.config.ts、tools/compile.mjs。
// 任何一处都不许自己拼 'projects/demo'。
//
// 解析优先级：--project > 位置参数 > 调用方给的 fallback（> cwd）

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// 带值的长选项。camel 也要收：`--fsRoot` 若不在表里，`flags.fsRoot` 会被当成 `true`，
// 而它的**值**变成位置参数——工程根就悄悄被读成那个目录（比"忽略 flag"更糟）。
const FLAG_WITH_VALUE = new Set(['--project', '--out', '--fs-root', '--fsRoot']);

/** 从 argv 里剥掉 node 与脚本路径，再把 --flag value 收成对象。
 *
 *  `withValue`：本模块不认识的"后面跟一个值"的 flag（例如 import-draw 的 `--kind`，
 *  它的值可能带空格）。不传就是原来的行为。
 *  @returns {{ flags: Record<string, unknown>, positionals: string[] }}
 */
export function parseArgs(argv, withValue = []) {
  const valued = withValue.length === 0 ? FLAG_WITH_VALUE : new Set([...FLAG_WITH_VALUE, ...withValue]);
  const rest = argv.slice(2).filter((a) => !/\.(mjs|cjs|js|ts|tsx)$/i.test(a));
  const flags = {};
  const positionals = [];
  for (let i = 0; i < rest.length; i += 1) {
    const a = rest[i];
    if (valued.has(a)) {
      flags[a.slice(2)] = rest[i + 1];
      i += 1;
      continue;
    }
    if (a.startsWith('--')) {
      flags[a.slice(2)] = true;
      continue;
    }
    positionals.push(a);
  }
  return { flags, positionals };
}

function realpathOr(p) {
  try {
    return fs.realpathSync.native(p);
  } catch {
    // 还没建出来（例如 --out 指向不存在的目录）时退回绝对路径，别在这里抛
    return path.resolve(p);
  }
}

/**
 * @param {string[]} argv  通常是 process.argv
 * @param {{ fallback?: string, ignorePositionals?: boolean }} [opts]
 *   ignorePositionals：给"argv 里还有别人的参数"的调用方用（vite 的 --port 5188
 *   会被当成位置参数，读成工程名，于是工程根变成 <cwd>/5188 —— 实测踩过）。
 * @returns {{ root: string, out: string, allow: string[], fsRoot: string }}
 */
export function resolveProject(argv = process.argv, opts = {}) {
  const { flags, positionals: positionalArgs } = parseArgs(argv);
  const positionals = opts.ignorePositionals === true ? [] : positionalArgs;
  const named = flags.project !== undefined || positionals.length > 0;
  const picked = flags.project ?? positionals[0] ?? opts.fallback ?? process.cwd();
  const root = realpathOr(picked);
  const out = realpathOr(flags.out ?? path.join(root, 'dist'));
  // fsRoot 的缺省：显式点名了工程 → 它的父目录（点名即授权到这一层，`--project projects/demo` 不用再带第二个 flag）；
  // 什么都没点 → HOME。两种都不允许随后用软链跳出这个边界（paths.mjs 负责判）。
  // 键名有坑：`parseArgs` 存的是命令行原名（`--fs-root` → `flags['fs-root']`），
  // 早先这里只读 `flags.fsRoot`，于是 `--fs-root` 被静默忽略、边界悄悄退回父目录。
  // 两种写法都收：文档写 kebab，个别调用方/老脚本用 camel。
  const fsFlag = flags['fs-root'] ?? flags.fsRoot;
  const fsRoot = realpathOr(
    fsFlag ?? (named ? path.dirname(root) : process.env.HOME ?? process.env.USERPROFILE ?? root),
  );
  const allow = [...new Set([root, out, path.dirname(root)])];
  return { root, out, allow, fsRoot };
}

/** 由谁判定越界：paths.mjs。这里只提供判据，不做策略 */
export function isInside(child, parent) {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // node tools/project.mjs --project <dir>：给人肉排查用
  console.log(JSON.stringify(resolveProject(process.argv), null, 2));
}
