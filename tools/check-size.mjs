#!/usr/bin/env node
// B0c · 尺寸门禁（arch-6 ②）：单文件 400 行 / 单函数 80 行 / 单文件导出 8 个
//
// 扫描（掩码 / 函数体区间 / 导出口径）在 size-scan.mjs；本文件管"阈值判定 + 债表额度 + 自检"。
// 债表 debt.json 里按三类各记一份「冻结账」：只许降不许涨，修回线内必须同步下调名单。
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  CONFIG,
  countExports,
  functionBlocks,
  isBarrel,
  mask,
  overlongFunctions,
  sizeSnapshot,
  walk,
} from './size-scan.mjs';

export { overlongFunctions, sizeSnapshot } from './size-scan.mjs';

const LIMITS = CONFIG.limits;
const DIRS = CONFIG.dirs;
const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));

/** 债表查一项：不在名单（或无债表）返回 none；名单内没记数返回 uncapped；记了数返回 capped。 */
function quotaState(map, key) {
  if (map === null || map === undefined || !map.has(key)) return { status: 'none' };
  const cap = map instanceof Map ? map.get(key) : null;
  return cap === null || cap === undefined ? { status: 'uncapped' } : { status: 'capped', cap };
}

/** 老口径（Set / Map）只当 fn-over-80 名单；新口径是 { files, exports, functions } 三张账。 */
function normalizeQuota(quota) {
  if (quota === null) return null;
  if (quota instanceof Set || quota instanceof Map) return { files: null, exports: null, functions: quota };
  return quota;
}

function fileViolationOf(rel, lines, quota, seen, violations) {
  if (lines <= LIMITS.fileLines) return;
  seen.add(rel);
  const q = quotaState(quota, rel);
  if (q.status === 'uncapped') return;
  if (q.status === 'capped' && lines <= q.cap) return;
  if (q.status === 'capped') {
    violations.push({
      file: rel,
      line: LIMITS.fileLines,
      message: `文件从账上 ${q.cap} 行涨到 ${lines} 行（冻结档只许降不许涨）`,
      fix: '把多出的行按职责搬到别的件里（或拆文件）；真要在 debt.json 里抬账，得写清为什么',
    });
    return;
  }
  violations.push({
    file: rel,
    line: LIMITS.fileLines,
    message: `文件 ${lines} 行，超硬线 ${LIMITS.fileLines} 行 ${lines - LIMITS.fileLines} 行`,
    fix: '按职责拆成两个文件：一个管"从哪读"，一个管"怎么产出"；拆完把两个都喂给测试，别拆出只有一行转调的空壳',
  });
}

function exportViolationOf(rel, masked, quota, seen, violations) {
  if (isBarrel(rel, masked)) return;
  const exports = countExports(masked);
  if (exports <= LIMITS.exports) return;
  seen.add(rel);
  const q = quotaState(quota, rel);
  if (q.status === 'uncapped') return;
  if (q.status === 'capped' && exports <= q.cap) return;
  if (q.status === 'capped') {
    violations.push({
      file: rel,
      line: 1,
      message: `导出从账上 ${q.cap} 个涨到 ${exports} 个（冻结档只许降不许涨）`,
      fix: '把只被本文件用的导出收成内部函数，或把新导出挂到更合适的模块；真要抬账就在 debt.json 写清为什么',
    });
    return;
  }
  violations.push({
    file: rel,
    line: 1,
    message: `导出 ${exports} 个，超硬线 ${LIMITS.exports} 个`,
    fix: '把只被本文件用的导出收成内部函数；确实要对外，按"数据面 / 操作面"拆成两个模块，别用一个文件当杂物间',
  });
}

function fnViolationOf(rel, block, quota, seen, violations) {
  const length = block.endLine - block.line + 1;
  if (length <= LIMITS.functionLines) return;
  const key = `${rel}::${block.name}`;
  seen.add(key);
  const q = quotaState(quota, key);
  if (q.status === 'uncapped') return;
  if (q.status === 'capped' && length <= q.cap) return;
  if (q.status === 'capped') {
    violations.push({
      file: rel,
      line: block.line,
      message: `函数 ${block.name} 从账上 ${q.cap} 行涨到 ${length} 行（冻结档只许降不许涨）`,
      fix: `要么把这 ${length - q.cap} 行搬到别的件里，要么在 debt.json 的 fn-over-80.sizes 里显式抬账（抬一次就要写清为什么）`,
    });
    return;
  }
  violations.push({
    file: rel,
    line: block.line,
    message: `函数 ${block.name} 共 ${length} 行，超硬线 ${LIMITS.functionLines} 行`,
    fix: '拆成"取数"与"落结果"两段：中间用显式变量交接，外层只剩调用；拆不动说明它同时在管两件事',
  });
}

/** 名单里已经修回线内的条目要报"该下调"（降了不调 = 门禁变摆设）。 */
function staleViolations(quotas, seen, violations) {
  const add = (file, message, fix) => violations.push({ file, line: 1, message, fix });
  if (quotas?.functions != null) {
    for (const key of quotas.functions.keys()) {
      if (seen.functions.has(key)) continue;
      const [file, name] = key.split('::');
      add(
        file,
        `「${name}」已不再超 80 行，但 debt.json 的 fn-over-80 名单里还有它`,
        '把 debt.json 的 fn-over-80 名单删掉这一条、count 减 1——额度只能靠"H 下调"来兑现，不然门禁就成了摆设',
      );
    }
  }
  if (quotas?.files != null) {
    for (const rel of quotas.files.keys()) {
      if (seen.files.has(rel)) continue;
      add(rel, `「${rel}」已不再超 400 行，但 debt.json 的 file-over-400 名单里还有它`, '把 debt.json 的 file-over-400 名单删掉这一条、count 减 1——额度只能靠下调来兑现');
    }
  }
  if (quotas?.exports != null) {
    for (const rel of quotas.exports.keys()) {
      if (seen.exports.has(rel)) continue;
      add(rel, `「${rel}」的导出已降到 8 个以内，但 debt.json 的 exports-over-8 名单里还有它`, '把 debt.json 的 exports-over-8 名单删掉这一条、count 减 1——额度只能靠下调来兑现');
    }
  }
}

/**
 * @param {string} [rootDir]
 * @param {Set<string> | Map<string, number | null> | null | { files?: Map | null, exports?: Map | null, functions?: Map | null }} [quota]
 *   `null` = 硬线，一个都不许超。
 *   - `Set` / `Map`（老口径，留兼容）：只当 `fn-over-80` 名单用（key = `file::name`）；
 *   - `{ files, exports, functions }`：三类超线各有自己的债表——文件行数（key = 相对路径）、
 *     导出个数（key = 相对路径）、函数行数（key = `file::name`）；每项的 Map 都是 `key → 账上数`。
 *     涨过账上数就红——"冻结"必须是"不许再涨"，不然它就成了"免检"。
 */
export function checkSize(rootDir = ROOT, quota = null) {
  const quotas = normalizeQuota(quota);
  const violations = [];
  const seen = { files: new Set(), exports: new Set(), functions: new Set() };
  for (const dir of DIRS) {
    for (const file of walk(path.join(rootDir, dir))) {
      const rel = path.relative(rootDir, file).split(path.sep).join('/');
      const src = readFileSync(file, 'utf8');
      const masked = mask(src);
      const lines = src.split('\n').length - (src.endsWith('\n') ? 1 : 0);
      fileViolationOf(rel, lines, quotas?.files ?? null, seen.files, violations);
      exportViolationOf(rel, masked, quotas?.exports ?? null, seen.exports, violations);
      for (const block of functionBlocks(masked)) {
        fnViolationOf(rel, block, quotas?.functions ?? null, seen.functions, violations);
      }
    }
  }
  staleViolations(quotas, seen, violations);
  return violations;
}

/**
 * 从 debt.json 里取某项的额度（`list` 名单 + `sizes` 账上行数）。
 * 没有该项返回 null（= 硬线，不许超）；`sizes` 缺某个键时记 null（老条目，只认名单不认涨）。
 */
export function quotaOf(rootDir, id) {
  let raw;
  try {
    raw = readFileSync(path.join(rootDir, 'debt.json'), 'utf8');
  } catch {
    return null;
  }
  const item = (JSON.parse(raw).items ?? []).find((entry) => entry.id === id);
  if (item === undefined || !Array.isArray(item.list)) return null;
  const sizes = item.sizes !== null && typeof item.sizes === 'object' ? item.sizes : {};
  return new Map(item.list.map((key) => [key, typeof sizes[key] === 'number' ? sizes[key] : null]));
}

function selfTest() {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'anim-size-'));
  try {
    mkdirSync(path.join(tmp, 'contract'), { recursive: true });
    writeFileSync(path.join(tmp, 'contract', 'big.ts'), `${'// pad\n'.repeat(401)}export const a = 1;\n`);
    writeFileSync(
      path.join(tmp, 'contract', 'many.ts'),
      `${Array.from({ length: 9 }, (_, i) => `export const v${i} = ${i};`).join('\n')}\n`,
    );
    const body = Array.from({ length: 81 }, (_, i) => `  const x${i} = ${i};`).join('\n');
    writeFileSync(path.join(tmp, 'contract', 'long.ts'), `export function huge() {\n${body}\n}\n`);
    // 假绿回归：返回类型是对象时，旧的"第一个 `{`"会算成 1 行。
    writeFileSync(
      path.join(tmp, 'contract', 'typed.ts'),
      `export function typed(): { a: string; b: number } {\n${body}\n}\n`,
    );
    // 不该被误判：返回类型对象、体只有 2 行。
    writeFileSync(path.join(tmp, 'contract', 'short.ts'), 'export function brief(): { a: string } {\n  return { a: "x" };\n}\n');

    const found = checkSize(tmp);
    const kinds = {
      file: found.some((v) => v.file.endsWith('big.ts')),
      exports: found.some((v) => v.file.endsWith('many.ts')),
      fn: found.some((v) => v.file.endsWith('long.ts')),
      typed: found.some((v) => v.file.endsWith('typed.ts')),
      shortQuiet: !found.some((v) => v.file.endsWith('short.ts')),
    };
    if (kinds.file && kinds.exports && kinds.fn && kinds.typed && kinds.shortQuiet) {
      console.log('[check-size] self-test ok：401 行 / 9 导出 / 81 行函数 / 返回类型带对象的 81 行函数都被抓到；短函数不误报');
      return;
    }
    console.error('[check-size] self-test 失败：门禁没抓到已知违规', kinds);
    process.exitCode = 1;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

const isMain = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  if (process.argv.includes('--self-test')) {
    selfTest();
  } else if (process.argv.includes('--list-fn')) {
    for (const item of overlongFunctions(ROOT)) console.log(`${item.length}\t${item.key}`);
  } else {
    const quotas = {
      files: quotaOf(ROOT, 'file-over-400'),
      exports: quotaOf(ROOT, 'exports-over-8'),
      functions: quotaOf(ROOT, 'fn-over-80'),
    };
    const violations = checkSize(ROOT, quotas);
    for (const v of violations) {
      console.error(`${v.file}:${v.line}  ${v.message}`);
      console.error(`  修法：${v.fix}`);
    }
    if (violations.length > 0) {
      console.error(`[check-size] ${violations.length} 条超线`);
      process.exitCode = 1;
    } else if (quotas.files === null && quotas.exports === null && quotas.functions === null) {
      console.log('[check-size] ok：文件 ≤400 行 / 函数 ≤80 行 / 导出 ≤8 个');
    } else {
      const countOf = (map) => (map === null ? 0 : map.size);
      console.log(
        `[check-size] ok：硬线 文件 ≤400 / 函数 ≤80 / 导出 ≤8；debt.json 已认账冻结（文件 ${countOf(quotas.files)} / 导出 ${countOf(quotas.exports)} / 函数 ${countOf(quotas.functions)}，只许降不许涨）`,
      );
    }
  }
}