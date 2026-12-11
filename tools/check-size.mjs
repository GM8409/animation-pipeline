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
function mask(src) {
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
  /\bfunction\b\s*\*?\s*[A-Za-z_$][\w$]*\s*\(|\bfunction\b\s*\*?\s*\(|\b(?:const|let|var)\s+[A-Za-z_$][\w$]*\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/g;

function functionBlocks(masked) {
  const pairs = bracePairs(masked);
  const blocks = [];
  for (const match of masked.matchAll(FUNCTION_START)) {
    const bodyOpen = masked.indexOf('{', match.index);
    if (bodyOpen === -1) continue;
    const close = pairs.get(bodyOpen);
    if (close === undefined) continue;
    const name = (match[0].match(/[A-Za-z_$][\w$]*(?=\s*\()/) ?? ['(匿名)'])[0];
    blocks.push({ start: match.index, line: lineAt(masked, match.index), endLine: lineAt(masked, close), name });
  }
  return blocks;
}

function countExports(masked) {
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

export function checkSize(rootDir = ROOT) {
  const violations = [];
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
        if (length > LIMITS.functionLines) {
          violations.push({
            file: rel,
            line: block.line,
            message: `函数 ${block.name} 共 ${length} 行，超硬线 ${LIMITS.functionLines} 行`,
            fix: '拆成"取数"与"落结果"两段：中间用显式变量交接，外层只剩调用；拆不动说明它同时在管两件事',
          });
        }
      }
    }
  }
  return violations;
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

    const found = checkSize(tmp);
    const kinds = {
      file: found.some((v) => v.file.endsWith('big.ts')),
      exports: found.some((v) => v.file.endsWith('many.ts')),
      fn: found.some((v) => v.file.endsWith('long.ts')),
    };
    if (kinds.file && kinds.exports && kinds.fn) {
      console.log('[check-size] self-test ok：401 行 / 9 导出 / 81 行函数，三条都被抓到');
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
  } else {
    const violations = checkSize();
    for (const v of violations) {
      console.error(`${v.file}:${v.line}  ${v.message}`);
      console.error(`  修法：${v.fix}`);
    }
    if (violations.length > 0) {
      console.error(`[check-size] ${violations.length} 条超线`);
      process.exitCode = 1;
    } else {
      console.log('[check-size] ok：文件 ≤400 行 / 函数 ≤80 行 / 导出 ≤8 个');
    }
  }
}
