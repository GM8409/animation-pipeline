#!/usr/bin/env node
// P2 · 债表门禁（arch-6 §"额度制"）：debt.json 记的数 = 仓库实测，**涨了红、降了也红**。
//
// 为什么要"降了也红"：额度只靠"改好了同步下调"兑现。没人下调，这次修掉的债就会在下次悄悄涨回来，
// 门禁重新变成摆设。降了就报一条，改 debt.json 两行的事。
//
// 本文件只核"数得清"的项；`what`/`impact`/`plan` 这类文字条目仍靠人写。
// `fn-over-80` 由 `check-size.mjs` 按名单核（它是函数体定位的原始出处），这里不重复。
//   npm run check:debt                 核一遍
//   node tools/check-debt.mjs --show   顺便打印每项的实测清单
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { countExports, mask } from './check-size.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const CODE_DIRS = ['contract', 'runtime', 'writer', 'host', 'tools'];
const ALL_DIRS = [...CODE_DIRS, 'tests'];
const EXTENSIONS = new Set(['.ts', '.tsx', '.mjs', '.js']);
const SKIP = new Set(['node_modules', 'dist', '.git']);

function walk(dir, out = []) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP.has(entry.name)) walk(abs, out);
      continue;
    }
    if (EXTENSIONS.has(path.extname(entry.name))) out.push(abs);
  }
  return out;
}

/** 各目录下的**代码**（注释与字符串内容已涂空）：`{ rel, masked }`。 */
function corpus(rootDir, dirs) {
  return dirs.flatMap((dir) =>
    walk(path.join(rootDir, dir)).map((file) => ({
      rel: path.relative(rootDir, file).split(path.sep).join('/'),
      masked: mask(readFileSync(file, 'utf8')),
    })),
  );
}

const occurrences = (masked, pattern) => masked.match(pattern)?.length ?? 0;

/** `runtime/render.ts` 的值导出个数。 */
export function renderExports(rootDir = ROOT) {
  return countExports(mask(readFileSync(path.join(rootDir, 'runtime', 'render.ts'), 'utf8')));
}

/**
 * `project.output` 的读取**处**数（按行算：同一行读 `w` 和 `h` 是改一处，不是两处）。
 * 只数 `project.output`——writer 里的 `options.output` / `body.output` 是建工程时的入参，
 * 不是"改尺寸要跟着动"的点。
 */
export function outputReads(rootDir = ROOT) {
  const hits = [];
  let count = 0;
  for (const { rel, masked } of corpus(rootDir, ['runtime', 'host'])) {
    const n = masked.split('\n').filter((line) => /project\.output\b/.test(line)).length;
    if (n > 0) {
      hits.push(`${rel}×${n}`);
      count += n;
    }
  }
  return { count, where: hits };
}

/** 只出现一次的类型导出（类型词汇表口径；值导出由 check-size 卡 8 个上限，不在此重复）。 */
export function deadTypeExports(rootDir = ROOT) {
  const files = corpus(rootDir, ALL_DIRS);
  const declared = new Map();
  for (const { rel, masked } of files) {
    for (const pattern of [/export\s+(?:type|interface)\s+([A-Za-z_$][\w$]*)/g, /export\s+type\s*\{([^}]*)\}/g]) {
      for (const match of masked.matchAll(pattern)) {
        const names = match[1] === undefined ? [] : match[1].includes(',') ? match[1].split(',') : [match[1]];
        for (const raw of names) {
          const name = raw.trim().replace(/^type\s+/, '');
          if (name.length > 0) declared.set(name, rel);
        }
      }
    }
  }
  const dead = [];
  for (const [name, rel] of declared) {
    const word = new RegExp(`\\b${name}\\b`, 'g');
    const total = files.reduce((sum, file) => sum + occurrences(file.masked, word), 0);
    if (total === 1) dead.push(`${name}（${rel}）`);
  }
  return dead;
}

/** 对比 debt.json：返回 `{ lines, problems }`，好让测试直接断言而不是读 stdout。 */
export function audit(rootDir = ROOT) {
  const debt = JSON.parse(readFileSync(path.join(rootDir, 'debt.json'), 'utf8'));
  const item = (id) => debt.items.find((entry) => entry.id === id);
  const measured = [
    { id: 'render-exports', count: renderExports(rootDir), note: 'runtime/render.ts 的值导出' },
    { id: 'output-reads', count: outputReads(rootDir).count, note: '`project.output` 的读取处（runtime + host，按行）' },
    { id: 'dead-exports', count: deadTypeExports(rootDir).length, note: '只出现一次的类型导出' },
  ];
  const lines = [];
  const problems = [];
  for (const { id, count, note } of measured) {
    const entry = item(id);
    if (entry === undefined) {
      problems.push(`${id}：debt.json 里没有这一项，但门禁在核它（要么补条目，要么从 check-debt 删掉这项）`);
      continue;
    }
    const diff = count - entry.count;
    const status = diff === 0 ? 'ok' : diff > 0 ? `↑ 涨了 ${diff}` : `↓ 少了 ${-diff}，该下调`;
    lines.push(`[check-debt] ${id.padEnd(14)} ${String(count).padStart(3)} / 记 ${entry.count}  ${status}  · ${note}`);
    if (diff === 0) continue;
    problems.push(
      `${id}：实测 ${count}，debt.json 记 ${entry.count}——${
        diff > 0 ? '新增的债要么还掉，要么写进债表并说明' : '改好了，把 entry.count 改成实测值'
      }`,
    );
  }
  return { lines, problems, where: { output: outputReads(rootDir).where, dead: deadTypeExports(rootDir) } };
}

function main() {
  const result = audit();
  for (const line of result.lines) console.log(line);
  if (process.argv.includes('--show')) {
    console.log(`\n[check-debt] output-reads：${result.where.output.join(' / ')}`);
    console.log(`[check-debt] dead-exports：${result.where.dead.join(' / ')}`);
  }
  if (result.problems.length > 0) {
    for (const problem of result.problems) console.error(`  ✗ ${problem}`);
    console.error(`[check-debt] ${result.problems.length} 项与债表不符`);
    process.exitCode = 1;
    return;
  }
  console.log('[check-debt] ok：三项债与 debt.json 一致');
}

const isMain = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) main();
