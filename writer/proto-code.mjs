// 程序化素材（engine:'code'）的注册落盘：`POST /proto/code { kind, source }`
//
// 与 createProto 同一条纪律：一次写完 `code.js` + `proto.json` + 登记进 project.json；
// 任一步失败就把新目录整个删掉，绝不留「存在但未登记」的半成品。
// 源码门禁复用 runtime 的 assertCodeSource（同一张规则表，不另抄一份）；
// 导出形状（draw / inspect / actions）的完整校验由前端 CLIPLAB.registerMaterial 在提交前先做。
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { assertCodeSource } from '../runtime/interpreters/code.ts';
import { ProjectOpError } from './op-error.mjs';
import { readProject } from './read.mjs';
import { assertDirFree, commitProto } from './proto-write.mjs';
import { appendProto, checkProto, fileOf, idOk, kindsOf, protoError } from './proto-registry.mjs';

const MAX_SOURCE = 200 * 1024;

/**
 * 注册一份程序化素材：写 `prototypes/<kind>/code.js` + `proto.json` 并登记进 project.json。
 * @param {string} rootDir 工程根
 * @param {{ kind?: unknown, source?: unknown }} [input]
 */
export async function createCodeProto(rootDir, input = {}) {
  const root = path.resolve(rootDir);
  const kind = idOk(typeof input.kind === 'string' ? input.kind.trim() : '');
  const source = input.source;
  if (typeof source !== 'string' || source.trim() === '') {
    throw new ProjectOpError('缺少 code.js 源码', [{ path: 'source', message: 'POST /proto/code 的形状是 { kind, source }，source 不能为空' }], 400);
  }
  if (source.length > MAX_SOURCE) {
    throw new ProjectOpError('code.js 源码太长', [{ path: 'source', message: `源码超过 ${MAX_SOURCE} 字符上限` }], 400);
  }
  try {
    assertCodeSource(source, kind);
  } catch (error) {
    throw new ProjectOpError('code.js 源码没过门禁', [{ path: 'source', message: error instanceof Error ? error.message : String(error) }], 400);
  }

  const scene = await readProject(root);
  const taken = new Set(kindsOf(scene.project));
  if (taken.has(kind)) protoError.taken(kind);

  const file = `prototypes/${kind}/code.js`;
  const doc = checkProto({ kind, engine: 'code', file, spec: {} }, fileOf(kind), '程序化素材过不了 schema');
  const dir = path.join(root, 'prototypes', kind);
  await assertDirFree(dir);
  await mkdir(dir, { recursive: true });
  try {
    await writeFile(path.join(dir, 'code.js'), source.endsWith('\n') ? source : `${source}\n`, 'utf8');
  } catch (error) {
    await rm(dir, { recursive: true, force: true });
    throw error;
  }
  await commitProto(root, { kind, doc, project: appendProto(scene.project, kind), dir });
  return { ok: true, kind, file };
}