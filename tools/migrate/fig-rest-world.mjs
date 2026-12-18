#!/usr/bin/env node
// 一次性迁移（2026-12-18）：绑定脱钩 —— 已绑定部件从主骨静息局部 bake 到静息原型空间。
//
// 用法：node --experimental-strip-types tools/migrate/fig-rest-world.mjs projects fixtures tests/fixtures
// 幂等：已有 `"coords": "world"` 的 fig 原型跳过。
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { bakeFigRestWorld } from '../../runtime/interpreters/fig-migrate.ts';

const walk = (dir, out = []) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(abs, out);
    else if (entry.name === 'proto.json') out.push(abs);
  }
  return out;
};

const roots = process.argv.slice(2);
if (roots.length === 0) {
  console.error('用法：node --experimental-strip-types tools/migrate/fig-rest-world.mjs <目录...>');
  process.exit(1);
}

let migrated = 0;
let skipped = 0;
for (const root of roots) {
  for (const file of walk(path.resolve(root))) {
    const doc = JSON.parse(readFileSync(file, 'utf8'));
    let source = doc;
    if (doc.proto !== undefined && doc.engine === undefined) source = doc.proto;
    if (source.engine !== 'fig') {
      skipped += 1;
      continue;
    }
    if (source.coords === 'world') {
      skipped += 1;
      continue;
    }
    const next = bakeFigRestWorld(source);
    const target = doc.proto !== undefined && doc.engine === undefined ? { ...doc, proto: next } : next;
    writeFileSync(file, `${JSON.stringify(target, null, 2)}\n`, 'utf8');
    migrated += 1;
    console.log(`baked ${path.relative(process.cwd(), file)}`);
  }
}
console.log(`done: ${migrated} migrated, ${skipped} skipped`);