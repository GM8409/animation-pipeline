// 尺寸门禁的扫描层（check-size.mjs 的"读数"部分）：扫文件 → 行数 / 导出数 / 函数体区间。
//
// 实现口径：先"掩码"（把字符串、模板、注释的内容涂成空格，保留换行），再按括号配对算函数体。
// 行首正则会把函数体内的嵌套函数当顶层——那种错会让门禁报假绿。
// 导出只数**值**导出：`export type` / `export interface` 不算（J4：一个文件只导出一个类型不是债）。
// `index.ts` 这种"只有 export ... from、没有逻辑"的 barrel 豁免条数，判据在 isBarrel 里。
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

export const CONFIG = {
  limits: { fileLines: 400, functionLines: 80, exports: 8 },
  dirs: ['contract', 'runtime', 'writer', 'host', 'tools'],
};
const EXTENSIONS = new Set(['.ts', '.tsx', '.mjs', '.js']);
const SKIP = new Set(['node_modules', 'dist', '.git', 'tests', 'projects']);

export function walk(dir, out = []) {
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

export function functionBlocks(masked) {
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
export function isBarrel(file, masked) {
  if (!/^index\.(ts|tsx|mjs|js)$/.test(path.basename(file))) return false;
  return !/export\s+(?:async\s+)?(?:function|class|const|let|var|enum|default)\b/.test(masked);
}

const lineCountOf = (src) => src.split('\n').length - (src.endsWith('\n') ? 1 : 0);

/** 超 80 行的函数清单（`file::name`），给 debt.json 落数用。 */
export function overlongFunctions(rootDir) {
  const out = [];
  for (const dir of CONFIG.dirs) {
    for (const file of walk(path.join(rootDir, dir))) {
      const rel = path.relative(rootDir, file).split(path.sep).join('/');
      const masked = mask(readFileSync(file, 'utf8'));
      for (const block of functionBlocks(masked)) {
        const length = block.endLine - block.line + 1;
        if (length > CONFIG.limits.functionLines) out.push({ key: `${rel}::${block.name}`, length });
      }
    }
  }
  return out;
}

/** 当前三类超线的实数快照（给 debt.json 落数用；只收超线项）。 */
export function sizeSnapshot(rootDir) {
  const snapshot = { files: {}, exports: {}, functions: {} };
  for (const dir of CONFIG.dirs) {
    for (const file of walk(path.join(rootDir, dir))) {
      const rel = path.relative(rootDir, file).split(path.sep).join('/');
      const src = readFileSync(file, 'utf8');
      const masked = mask(src);
      const lines = lineCountOf(src);
      if (lines > CONFIG.limits.fileLines) snapshot.files[rel] = lines;
      if (!isBarrel(rel, masked)) {
        const exports = countExports(masked);
        if (exports > CONFIG.limits.exports) snapshot.exports[rel] = exports;
      }
      for (const block of functionBlocks(masked)) {
        const length = block.endLine - block.line + 1;
        if (length > CONFIG.limits.functionLines) snapshot.functions[`${rel}::${block.name}`] = length;
      }
    }
  }
  return snapshot;
}