#!/usr/bin/env node
// B0c · 尺寸门禁（arch-6 ②）：单文件 400 行 / 单函数 80 行 / 单文件导出 8 个
//
// 实现口径（按 R18 的教训）：先"掩码"（把字符串、模板、注释的内容涂成空格，保留换行），
// 再按括号配对算函数体。行首正则会把函数体内的嵌套函数当顶层——那种错会让门禁报假绿。
//
// 导出只数**值**导出：`export type` / `export interface` 不算（J4：一个文件只导出一个类型不是债）。
// `index.ts` 这种"只有 export ... from、没有逻辑"的 barrel 豁免条数，判据写死在本文件里。
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const LIMITS = { fileLines: 400, functionLines: 80, exports: 8 };
const DIRS = ['contract', 'runtime', 'writer', 'host', 'tools'];
const EXTENSIONS = new Set(['.ts', '.tsx', '.mjs', '.js']);
const SKIP = new Set(['node_modules', 'dist', '.git', 'tests', 'projects']);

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

/** 把字符串 / 模板 / 注释的内容涂成空格，保留换行与引号本身：括号计数只看代码。 */
export function mask(src) {
  let out = '';
  let state = 'code';
  const pushSpace = (c) => (c === '\n' ? '\n' : ' ');
  for (let i = 0; i < src.length; i += 1) {
    const c = src[i];
    const n = src[i + 1];
    if (state === 'code') {
      if (c === '/' && n === '/') {
        state = 'line';
        out += '  ';
        i += 1;
        continue;
      }
      if (c === '/' && n === '*') {
        state = 'block';
        out += '  ';
        i += 1;
        continue;
      }
      if (c === '"') state = 'double';
      if (c === "'") state = 'single';
      if (c === '`') state = 'template';
      out += c;
      continue;
    }
    if (state === 'line') {
      if (c === '\n') state = 'code';
      out += pushSpace(c);
      continue;
    }
    if (state === 'block') {
      if (c === '*' && n === '/') {
        state = 'code';
        out += '  ';
        i += 1;
        continue;
      }
      out += pushSpace(c);
      continue;
    }
    if (c === '\\') {
      out += '  ';
      i += 1;
      continue;
    }
    if ((state === 'single' && c === "'") || (state === 'double' && c === '"') || (state === 'template' && c === '`')) {
      state = 'code';
      out += c;
      continue;
    }
    out += pushSpace(c);
  }
  return out;
}

const lineAt = (src, index) => src.slice(0, index).split('\n').length;

function bracePairs(masked) {
  const stack = [];
  const pairs = new Map();
  for (let i = 0; i < masked.length; i += 1) {
    if (masked[i] === '{') stack.push(i);
    if (masked[i] === '}') {
      const open = stack.pop();
      if (open !== undefined) pairs.set(open, i);
    }
  }
  return pairs;
}

const FUNCTION_START =
  /\bfunction\b\s*\*?\s*[A-Za-z_$][\w$]*\s*(?:<[^>()]*>)?\s*\(|\bfunction\b\s*\*?\s*\(|\b(?:const|let|var)\s+[A-Za-z_$][\w$]*\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/g;

/** 返回类型里还能继续写下去的字符：`{a} | {b}`、`Array<{a}>`、`({a}) => void` 之类。 */
const TYPE_CONTINUES = new Set(['|', '&', ',', '[', '(', '.', '<', ':']);

/**
 * 找**函数体**的左花括号。
 *
 * 旧的写法是 `masked.indexOf('{', match.index)`，会跳进参数解构或返回类型对象里：
 * `function figEdit(proto, edit): { proto: FigProto; bone: string } {` 的第一个 `{` 是返回类型，
 * 配对的 `}` 就在同一行，于是这个函数被算成 1 行——**假绿**（2026-12-14 拆 PaintCanvas 时才发现）。
 *
 * 现在按语法走：箭头函数在 `=>` 之后找；具名函数先配对参数括号，再跳过返回类型（可以是对象、
 * 泛型、联合），落在真正跟"语句块"位置的那个 `{`。返回 -1 表示"没找到带花括号的函数体"
 * （纯表达式体的箭头函数、只有声明没有实现的 overload），不参与行数统计。
 */
function bodyOpenOf(masked, pairs, match) {
  const skipSpace = (from) => {
    let i = from;
    while (i < masked.length && /\s/.test(masked[i])) i += 1;
    return i;
  };

  if (match[0].trimEnd().endsWith('=>')) {
    const at = skipSpace(match.index + match[0].length);
    return masked[at] === '{' ? at : -1;
  }

  const paren = masked.indexOf('(', match.index);
  if (paren === -1) return -1;
  let depth = 0;
  let close = -1;
  for (let i = paren; i < masked.length; i += 1) {
    if (masked[i] === '(') depth += 1;
    else if (masked[i] === ')') {
      depth -= 1;
      if (depth === 0) {
        close = i;
        break;
      }
    }
  }
  if (close === -1) return -1;

  let at = skipSpace(close + 1);
  for (let guard = 0; guard < 16; guard += 1) {
    const candidate = masked.indexOf('{', at);
    if (candidate === -1) return -1;
    const end = pairs.get(candidate);
    if (end === undefined) return -1;
    const next = skipSpace(end + 1);
    // 候选 `{...}` 后面跟 `{`：前者是返回类型，后者才是体（`): { a: string } {`）。
    if (masked[next] === '{') return next;
    // 后面跟 `|` / `&` / `<` 等：它还是类型的一部分，继续往后找。
    if (TYPE_CONTINUES.has(masked[next])) {
      at = next;
      continue;
    }
    return candidate;
  }
  return -1;
}

function functionBlocks(masked) {
  const pairs = bracePairs(masked);
  const blocks = [];
  for (const match of masked.matchAll(FUNCTION_START)) {
    const bodyOpen = bodyOpenOf(masked, pairs, match);
    if (bodyOpen === -1) continue;
    const close = pairs.get(bodyOpen);
    if (close === undefined) continue;
    const name = (match[0].match(/[A-Za-z_$][\w$]*(?=\s*\()/) ?? ['(匿名)'])[0];
    blocks.push({ start: match.index, line: lineAt(masked, match.index), endLine: lineAt(masked, close), name });
  }
  return blocks;
}

export function countExports(masked) {
  let count = 0;
  for (const match of masked.matchAll(/export\s+(type\s+)?\{([^}]*)\}/g)) {
    if (match[1]) continue;
    const names = match[2]
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && !s.startsWith('type '));
    count += names.length;
  }
  const declarations = masked.match(/export\s+(?:async\s+)?(?:function|class|const|let|var|enum|default)\b/g);
  count += declarations === null ? 0 : declarations.length;
  return count;
}

/** barrel：文件名是 index.*，且只有 `export ... from` 转发，没有自己的声明。 */
function isBarrel(file, masked) {
  if (!/^index\.(ts|tsx|mjs|js)$/.test(path.basename(file))) return false;
  return !/export\s+(?:async\s+)?(?:function|class|const|let|var|enum|default)\b/.test(masked);
}

/**
 * @param {string} [rootDir]
 * @param {Set<string> | Map<string, number | null> | null} [quota]
 *   债表认账的名单；null = 硬线，一个都不许超。
 *   - `Set`：老口径，只认名单、不管涨（已废弃，留着兼容测试）；
 *   - `Map`：新口径，`key → 账上行数`（null = 没记数，老条目）。涨过账上数就红——
 *     "冻结"必须是"不许再涨"，不然它就成了"免检"（`initProject` 89→93 就是这么过去的）。
 */
export function checkSize(rootDir = ROOT, quota = null) {
  const violations = [];
  const seen = new Set();
  for (const dir of DIRS) {
    for (const file of walk(path.join(rootDir, dir))) {
      const rel = path.relative(rootDir, file).split(path.sep).join('/');
      const src = readFileSync(file, 'utf8');
      const masked = mask(src);
      const lines = src.split('\n').length - (src.endsWith('\n') ? 1 : 0);

      if (lines > LIMITS.fileLines) {
        violations.push({
          file: rel,
          line: LIMITS.fileLines,
          message: `文件 ${lines} 行，超硬线 ${LIMITS.fileLines} 行 ${lines - LIMITS.fileLines} 行`,
          fix: '按职责拆成两个文件：一个管"从哪读"，一个管"怎么产出"；拆完把两个都喂给测试，别拆出只有一行转调的空壳',
        });
      }

      if (!isBarrel(rel, masked)) {
        const exports = countExports(masked);
        if (exports > LIMITS.exports) {
          violations.push({
            file: rel,
            line: 1,
            message: `导出 ${exports} 个，超硬线 ${LIMITS.exports} 个`,
            fix: '把只被本文件用的导出收成内部函数；确实要对外，按"数据面 / 操作面"拆成两个模块，别用一个文件当杂物间',
          });
        }
      }

      for (const block of functionBlocks(masked)) {
        const length = block.endLine - block.line + 1;
        if (length <= LIMITS.functionLines) continue;
        const key = `${rel}::${block.name}`;
        seen.add(key);
        if (quota !== null && quota.has(key)) {
          const cap = quota instanceof Map ? quota.get(key) : null;
          if (cap === null || cap === undefined || length <= cap) continue;
          violations.push({
            file: rel,
            line: block.line,
            message: `函数 ${block.name} 从账上 ${cap} 行涨到 ${length} 行（冻结档只许降不许涨）`,
            fix: '要么把这 ${length - cap} 行搬到别的件里，要么在 debt.json 的 fn-over-80.sizes 里显式抬账（抬一次就要写清为什么）',
          });
          continue;
        }
        violations.push({
          file: rel,
          line: block.line,
          message: `函数 ${block.name} 共 ${length} 行，超硬线 ${LIMITS.functionLines} 行`,
          fix: '拆成"取数"与"落结果"两段：中间用显式变量交接，外层只剩调用；拆不动说明它同时在管两件事',
        });
      }
    }
  }
  if (quota !== null) {
    for (const key of quota.keys()) {
      if (seen.has(key)) continue;
      const [file, name] = key.split('::');
      violations.push({
        file,
        line: 1,
        message: `「${name}」已不再超 80 行，但 debt.json 的 fn-over-80 名单里还有它`,
        fix: '把 debt.json 的 fn-over-80 名单删掉这一条、count 减 1——额度只能靠"H 下调"来兑现，不然门禁就成了摆设',
      });
    }
  }
  return violations;
}

/** 超 80 行的函数清单（`file::name`），给 debt.json 落数用。 */
export function overlongFunctions(rootDir = ROOT) {
  const out = [];
  for (const dir of DIRS) {
    for (const file of walk(path.join(rootDir, dir))) {
      const rel = path.relative(rootDir, file).split(path.sep).join('/');
      const masked = mask(readFileSync(file, 'utf8'));
      for (const block of functionBlocks(masked)) {
        const length = block.endLine - block.line + 1;
        if (length > LIMITS.functionLines) out.push({ key: `${rel}::${block.name}`, length });
      }
    }
  }
  return out;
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
    for (const item of overlongFunctions()) console.log(`${item.length}\t${item.key}`);
  } else {
    const quota = quotaOf(ROOT, 'fn-over-80');
    const violations = checkSize(ROOT, quota);
    for (const v of violations) {
      console.error(`${v.file}:${v.line}  ${v.message}`);
      console.error(`  修法：${v.fix}`);
    }
    if (violations.length > 0) {
      console.error(`[check-size] ${violations.length} 条超线`);
      process.exitCode = 1;
    } else if (quota === null) {
      console.log('[check-size] ok：文件 ≤400 行 / 函数 ≤80 行 / 导出 ≤8 个');
    } else {
      console.log(`[check-size] ok：文件 ≤400 行 / 导出 ≤8 个；函数 ≤80 行（顶格 ${quota.size} 个，债表 fn-over-80 已认账）`);
    }
  }
}
