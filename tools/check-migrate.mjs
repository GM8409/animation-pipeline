#!/usr/bin/env node
// B0c · 契约门禁（arch-6 ⑧ 第 3 条 / arch-0 A14.2）
//
// B0 只上这一条：**第二份 schema 不许存在**。
// 判据是 `z.object(` / `z.strictObject(` 只允许出现在 contract/schema/ 下——
// 它挡的不是"故意兼容"，而是"顺手在 writer 里补一个宽松校验器"；那个东西一旦存在就是第二契约，且永远不会被删。
//
// 迁移脚本与 golden 用例那两条要到第一次 SCHEMA_VERSION 提升时才上（J5），这里不做。
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const DIRS = ['contract', 'runtime', 'writer', 'host'];
const EXTENSIONS = new Set(['.ts', '.tsx', '.mjs', '.js']);
const SKIP = new Set(['node_modules', 'dist', '.git', 'projects', 'tests']);
const ALLOWED_PREFIX = 'contract/schema/';
const PATTERN = /\bz\.(?:strictObject|object)\s*\(/;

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

export function checkMigrate(rootDir = ROOT) {
  const violations = [];
  for (const dir of DIRS) {
    for (const file of walk(path.join(rootDir, dir))) {
      const rel = path.relative(rootDir, file).split(path.sep).join('/');
      if (rel.startsWith(ALLOWED_PREFIX)) continue;
      const lines = readFileSync(file, 'utf8').split('\n');
      lines.forEach((line, i) => {
        if (!PATTERN.test(line)) return;
        violations.push({
          file: rel,
          line: i + 1,
          message: `在 ${rel} 里手写了 zod schema：契约只能有一份（A14.2）`,
          fix: `把这份判定搬进 contract/schema/，或直接用 schemaForFile(file) 查已有的那份；writer 只许调 validate，不许自己造 schema`,
        });
      });
    }
  }
  return violations;
}

function selfTest() {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'anim-migrate-'));
  try {
    mkdirSync(path.join(tmp, 'contract', 'schema'), { recursive: true });
    mkdirSync(path.join(tmp, 'writer'), { recursive: true });
    writeFileSync(path.join(tmp, 'contract', 'schema', 'ok.ts'), 'const a = z.object({});\n', 'utf8');
    writeFileSync(path.join(tmp, 'writer', 'bad.mjs'), 'const b = z.strictObject({});\n', 'utf8');

    const found = checkMigrate(tmp);
    const hit = found.filter((v) => v.file === 'writer/bad.mjs');
    const falsePositive = found.filter((v) => v.file.startsWith('contract/schema/'));
    if (hit.length === 1 && falsePositive.length === 0) {
      console.log('[check-migrate] self-test ok：writer 里的 z.strictObject 被抓到，contract/schema/ 内的不误报');
      return;
    }
    console.error('[check-migrate] self-test 失败', { hit: hit.length, falsePositive: falsePositive.length });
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
    const violations = checkMigrate();
    for (const v of violations) {
      console.error(`${v.file}:${v.line}  ${v.message}`);
      console.error(`  修法：${v.fix}`);
    }
    if (violations.length > 0) {
      console.error(`[check-migrate] ${violations.length} 处第二契约`);
      process.exitCode = 1;
    } else {
      console.log('[check-migrate] ok：zod schema 只长在 contract/schema/ 里');
    }
  }
}
