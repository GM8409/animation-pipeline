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
// 整份 draw 角色工程（layers / skeleton）搬骨 + 层 + 部件 + 权重 + IK；只有顶层
// bones/sockets 的旧 rig 文件仍只搬骨架（`parts` 留空）。
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs, resolveProject } from './project.mjs';
import { importDrawProto } from '../writer/proto-ops.mjs';

async function main() {
  // 参数解析与 `tools/project.mjs` 同一份（P1 ⑩）；`--kind` 的值可能带空格，声明成带值 flag。
  const { flags, positionals } = parseArgs(process.argv, ['--kind']);
  const file = positionals.find((a) => /\.json$/i.test(a));
  if (file === undefined) {
    console.error('用法：node tools/import-draw.mjs <draw-proto.json> [--project <工程根>] [--kind <素材名>]');
    process.exit(2);
  }
  const { root } = resolveProject(['node', 'import-draw', ...(flags.project ? ['--project', flags.project] : [])]);
  const draw = JSON.parse(readFileSync(path.resolve(file), 'utf8'));
  const result = await importDrawProto(root, { kind: flags.kind, draw });
  console.log(`导入完成：${result.kind} → ${result.file}（${result.bones} 根骨，${result.parts} 个部件，${result.layers} 层）`);
}

await main();
