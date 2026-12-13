#!/usr/bin/env node
// tools/import-draw.mjs —— 把一份 draw 骨架导成我们的 `prototypes/<kind>/proto.json`（M4-04）
//
// draw 的写法是"只写左边、右边自动生成"（`lib/rig.js` 的 expandBones / expandSockets），
// 我们的 schema 是展开后的形状且 strict，所以导入必须在这一步折平，不能把 `mirror` 背进运行时。
//
// 用法：
//   node tools/import-draw.mjs <draw-proto.json> [--project <工程根>] [--kind <素材名>]
//     --project 缺省按 tools/project.mjs 的规则（位置参数 / cwd）
//     --kind    缺省取文件里的 kind
//
// **只搬骨架**：draw 的 shape → 我们的 parts/box 是迁移的活（M5），这里不假装做完。
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { resolveProject } from './project.mjs';
import { importDrawProto } from '../writer/proto-ops.mjs';

/** 位置参数里的第一个 .json 是输入文件；`--kind` 单独取（它可能带空格）。 */
function argsOf(argv) {
  const rest = argv.slice(2);
  const flags = {};
  const files = [];
  for (let i = 0; i < rest.length; i += 1) {
    const a = rest[i];
    if (a === '--kind' || a === '--project') {
      flags[a.slice(2)] = rest[i + 1];
      i += 1;
    } else if (a.startsWith('--')) {
      flags[a.slice(2)] = true;
    } else if (/\.json$/i.test(a)) {
      files.push(a);
    }
  }
  return { flags, file: files[0] };
}

async function main() {
  const { flags, file } = argsOf(process.argv);
  if (file === undefined) {
    console.error('用法：node tools/import-draw.mjs <draw-proto.json> [--project <工程根>] [--kind <素材名>]');
    process.exit(2);
  }
  const { root } = resolveProject(['node', 'import-draw', ...(flags.project ? ['--project', flags.project] : [])]);
  const draw = JSON.parse(readFileSync(path.resolve(file), 'utf8'));
  const result = await importDrawProto(root, { kind: flags.kind, draw });
  console.log(`导入完成：${result.kind} → ${result.file}（${result.bones} 根骨，部件留空待迁移）`);
}

await main();
