#!/usr/bin/env node
// 一次性迁移（2026-12-14）：`Clip.cam: { keys }` → `Clip.channels: [{ channel:'cam', blocks }]`
//
// 只改 JSON 文本里 cam 那一块，其余字节原样保留：迁移的 diff 要能一眼看完，
// 整份 `JSON.stringify` 会把 demo 的紧凑写法摊平，评审就只剩"几百行都变了"。
//
// 用法：node tools/migrate/cam-to-channels.mjs projects tests/fixtures
// 幂等：已经有 `"channels"` 的文件跳过。
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));

const walk = (dir, out = []) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(abs, out);
    else if (entry.name.endsWith('.json')) out.push(abs);
  }
  return out;
};

/** 从 `start`（指向 `{`）开始做括号配对，返回配对的 `}` 下标。字符串里的括号不参与（文件里没有转义括号）。 */
function closeOf(text, start, open, close) {
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (ch === '\\') i += 1;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === open) depth += 1;
    else if (ch === close) {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  throw new Error('括号不配对');
}

/** 把 `"cam": { "keys": [...] }` 换成 `"channels": [{...}]`，返回新文本；没有 cam 返回 null。 */
export function migrateText(text, label) {
  if (text.includes('"channels"')) return null;
  const camKey = text.indexOf('"cam"');
  if (camKey === -1) return null;

  const lineStart = text.lastIndexOf('\n', camKey) + 1;
  const indent = text.slice(lineStart, camKey).match(/^\s*/)[0];

  const braceAt = text.indexOf('{', camKey);
  const braceEnd = closeOf(text, braceAt, '{', '}');
  const camText = text.slice(braceAt, braceEnd + 1);

  // keys 的值：`"keys"` 后面的 `[`，配对到 `]`。
  const keysLabel = camText.indexOf('"keys"');
  if (keysLabel === -1) throw new Error(`${label}: cam 里没有 keys`);
  const arrayAt = camText.indexOf('[', keysLabel);
  const arrayEnd = closeOf(camText, arrayAt, '[', ']');
  const keysText = camText.slice(arrayAt, arrayEnd + 1);

  let index = 0;
  const blocksText = keysText.replace(/\{\s*"at":/g, () => `{ "bid": "k${index++}", "at":`);

  const pad = (extra) => indent + ' '.repeat(extra);
  const replacement = [
    '"channels": [',
    `${pad(2)}{`,
    `${pad(4)}"id": "cam",`,
    `${pad(4)}"channel": "cam",`,
    `${pad(4)}"blocks": ${blocksText}`,
    `${pad(2)}}`,
    `${indent}],`,
  ].join('\n');

  // 原块可能自带尾逗号：`"cam": {...},` → 替换后只留一个逗号。
  const after = text.slice(braceEnd + 1);
  const tail = after.startsWith(',') ? 1 : 0;
  return text.slice(0, camKey) + replacement + after.slice(tail);
}

const isMain = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const targets = process.argv.slice(2);
  if (targets.length === 0) {
    console.error('用法：node tools/migrate/cam-to-channels.mjs projects tests/fixtures');
    process.exitCode = 1;
  } else {
    let changed = 0;
    for (const target of targets) {
      const dir = path.resolve(ROOT, target);
      for (const file of walk(dir)) {
        const text = readFileSync(file, 'utf8');
        const next = migrateText(text, path.relative(ROOT, file));
        if (next === null) continue;
        JSON.parse(next); // 迁完必须还是合法 JSON；炸了就停下，别写坏工程
        writeFileSync(file, next, 'utf8');
        changed += 1;
        console.log(`migrated ${path.relative(ROOT, file)}`);
      }
    }
    console.log(`[cam-to-channels] ${changed} 个文件`);
  }
}
