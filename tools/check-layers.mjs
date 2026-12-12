#!/usr/bin/env node
// B0c · 结构门禁（arch-5 I2 / arch-0 A10 / arch-6 ①）
//
// B0 只查"四层单向"与 ".tsx 白名单"（arch-6 J5：跨模块那条等 cam/ 真存在再上）。
// 做法是读 `from '...'` 与 `import('...')` 的字符串，不解析 TS 类型——够用且快。
//
// 四层的方向（单向，不许回指）：
//   contract ← runtime ← host
//   contract ← writer
// 所以 contract 谁都看不见；runtime 只看得见 contract；host 看得见 contract 与 runtime；
// writer 看得见 contract 与 tools/project.mjs（I9 点名它是 resolveProject 的消费者）。
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const LAYERS = ['contract', 'runtime', 'writer', 'host'];
const EXTENSIONS = new Set(['.ts', '.tsx', '.mjs', '.js']);
const SKIP = new Set(['node_modules', 'dist', '.git', 'projects', 'tests', 'docs']);

const ALLOWED_LAYERS = {
  contract: ['contract'],
  runtime: ['contract', 'runtime'],
  writer: ['contract', 'writer', 'tools'],
  host: ['contract', 'runtime', 'host'],
};
const ALLOWED_PACKAGES = {
  contract: ['zod'],
  runtime: ['zod'],
  writer: [],
  host: ['react', 'react-dom', 'zod'],
};
// 允许出现 JSX 的根：一个个**页面**，不是一个笼统的 host。
// 2026-12-12：`host/paint` 是绘画台（draw 原样的那一页），与 app（剪辑）/ cam / play 同级——
// 两个入口是两个页面，不是同一个壳里的两个视图。
const TSX_ROOTS = ['host/components', 'host/app', 'host/paint', 'host/cam', 'host/play'];

/**
 * 引擎私有区（arch-1.6 H2.1）：fig 的骨 / 部件 / 画法只许被解释器读。
 *
 * 为什么是门禁而不是约定：这套形状是"最可能被判定为语义错"的一块。它只要不越过
 * InstanceView / DrawCall / 账本，改它就只有一处；一旦有人图省事从账本里读 Bone，
 * 骨架语义一错，代价就从"改一个文件"变成"重写变换链"。
 */
const ENGINE_PRIVATE = [{ file: 'contract/schema/fig.ts', owners: ['contract/', 'runtime/interpreters/'] }];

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

function specifiers(src) {
  const found = new Set();
  for (const match of src.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g)) found.add(match[1]);
  for (const match of src.matchAll(/\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) found.add(match[1]);
  for (const match of src.matchAll(/\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) found.add(match[1]);
  return [...found];
}

const layerOf = (abs, root) => {
  const rel = path.relative(root, abs);
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return rel.split(path.sep)[0];
};

/** 一条 import → { kind, value }：'layer' | 'package' | 'builtin' | 'outside' */
function classify(spec, importerAbs, root) {
  if (spec.startsWith('.')) {
    const target = path.resolve(path.dirname(importerAbs), spec);
    const layer = layerOf(target, root);
    return layer === null ? { kind: 'outside', value: spec } : { kind: 'layer', value: layer };
  }
  if (spec.startsWith('node:')) return { kind: 'builtin', value: spec.slice(5) };
  if (/^[a-zA-Z]:[\\/]/.test(spec) || spec.startsWith('/')) return { kind: 'outside', value: spec };
  if (/^(fs|path|url|os|crypto|http|https|child_process|process|util|stream|events|assert)$/.test(spec)) {
    return { kind: 'builtin', value: spec };
  }
  return { kind: 'package', value: spec };
}

const packageName = (spec) => (spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0]);

export function checkLayers(rootDir = ROOT) {
  const violations = [];
  for (const layer of LAYERS) {
    for (const file of walk(path.join(rootDir, layer))) {
      const rel = path.relative(rootDir, file).split(path.sep).join('/');
      const src = readFileSync(file, 'utf8');

      if (file.endsWith('.tsx') && !TSX_ROOTS.some((allowed) => rel.startsWith(`${allowed}/`))) {
        violations.push({
          file: rel,
          message: '.tsx 只许出现在 host/components · host/app · host/paint · host/cam · host/play',
          fix: '把组件移到 host/components/ 下；contract / runtime / writer 里出现 JSX 说明表现层漏进了核心层',
        });
      }

      for (const spec of specifiers(src)) {
        const target = classify(spec, file, rootDir);

        if (spec.startsWith('.')) {
          const abs = path.resolve(path.dirname(file), spec).split(path.sep).join('/');
          const owned = ENGINE_PRIVATE.find((rule) => abs.endsWith(`/${rule.file}`));
          if (owned && !owned.owners.some((prefix) => rel.startsWith(prefix))) {
            violations.push({
              file: rel,
              message: `import '${spec}'：${owned.file} 是引擎私有区，只有 ${owned.owners.join(' / ')} 能读`,
              fix: '骨 / 部件 / 画法不许出解释器。渲染器要的是盒子与 alpha（InstanceView），不是 Bone；把需要的东西放进 view 或账本，别把原型形状漏出来',
            });
            continue;
          }
        }

        if (target.kind === 'layer' && !ALLOWED_LAYERS[layer].includes(target.value)) {
          violations.push({
            file: rel,
            message: `import '${spec}'：${layer} 层不许依赖 ${target.value} 层`,
            fix: `方向是 contract ← runtime/writer ← host。把 ${target.value} 需要的东西下沉到 contract（只放类型与 schema），或把调用方搬到 ${target.value} 那一侧`,
          });
          continue;
        }
        if (target.kind === 'builtin' && layer !== 'writer') {
          violations.push({
            file: rel,
            message: `import '${spec}'：${layer} 层不许碰 Node 内置模块`,
            fix: '文件系统只归 writer；contract / runtime / host 要数据就让 writer 读好再传进来',
          });
          continue;
        }
        if (target.kind === 'package' && !ALLOWED_PACKAGES[layer].includes(packageName(target.value))) {
          violations.push({
            file: rel,
            message: `import '${spec}'：${layer} 层不许直接依赖 ${packageName(target.value)}`,
            fix:
              layer === 'contract'
                ? 'contract 只许 import zod（A9：一份 schema 出三样，多一个依赖就多一个漂移点）'
                : '换成契约里的类型；真的需要这个包，先想清楚它属于哪一层，再把它放进那一层的白名单',
          });
        }
      }
    }
  }
  return violations;
}

function selfTest() {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'anim-layers-'));
  try {
    const write = (rel, content) => {
      const abs = path.join(tmp, rel);
      mkdirSync(path.dirname(abs), { recursive: true });
      writeFileSync(abs, content, 'utf8');
    };
    write('host/b.ts', 'export const b = 1;\n');
    write('contract/a.ts', "import { b } from '../host/b.ts';\nexport const a = b;\n");
    write('runtime/c.ts', "import fs from 'node:fs';\nexport const c = fs;\n");
    write('host/widget.tsx', 'export const W = () => null;\n');
    write('contract/schema/fig.ts', 'export const FigProtoShape = 1;\n');
    write('runtime/interpreters/fig.ts', "import { FigProtoShape } from '../../contract/schema/fig.ts';\nexport const f = FigProtoShape;\n");
    write('runtime/ledger.ts', "import { FigProtoShape } from '../contract/schema/fig.ts';\nexport const l = FigProtoShape;\n");

    const found = checkLayers(tmp);
    const kinds = {
      upward: found.some((v) => v.file === 'contract/a.ts'),
      builtin: found.some((v) => v.file === 'runtime/c.ts'),
      tsx: found.some((v) => v.file === 'host/widget.tsx'),
      engineLeak: found.some((v) => v.file === 'runtime/ledger.ts'),
      engineOwner: found.some((v) => v.file === 'runtime/interpreters/fig.ts'),
    };
    if (kinds.upward && kinds.builtin && kinds.tsx && kinds.engineLeak && !kinds.engineOwner) {
      console.log('[check-layers] self-test ok：contract→host / runtime→node:fs / 越界 .tsx / 账本偷读 fig，四条都被抓到；解释器读 fig 放行');
      return;
    }
    console.error('[check-layers] self-test 失败：门禁没抓到已知违规，或误报了解释器', kinds);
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
    const violations = checkLayers();
    for (const v of violations) {
      console.error(`${v.file}  ${v.message}`);
      console.error(`  修法：${v.fix}`);
    }
    if (violations.length > 0) {
      console.error(`[check-layers] ${violations.length} 条越界`);
      process.exitCode = 1;
    } else {
      console.log('[check-layers] ok：contract ← runtime/writer ← host 单向，.tsx 只在允许的四处，fig 形状不出解释器');
    }
  }
}
