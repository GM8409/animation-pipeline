// M4-01～03 · 素材的复制 / 删除 / 重命名 —— draw 的"工程"就是这里的**素材**
//
// draw 一个工程 = 一个角色（duplicateProject / deleteProject / renameProject），搬到本工程是
// `prototypes/<kind>/` 的目录 + 登记表，不是 `project.json` 那一层（那是"片子"）。
// 判据与"写 proto.json → 写 project.json"这段在 `proto-registry.mjs`（P1 ⑧ 前抄了五遍）；
// 回滚策略留在各自函数里，因为它跟目录是新建 / cp / rename 来的绑在一起。
import { cp, rename as renameDir, rm } from 'node:fs/promises';
import path from 'node:path';
import { ProjectOpError } from './op-error.mjs';
import { readProject } from './read.mjs';
import { writeDoc } from './write.mjs';
import { protoFromDrawProject, protoFromDrawRig } from './draw-import.mjs';
import {
  appendProto,
  checkProject,
  checkProto,
  fileOf,
  idOk,
  kindsOf,
  protoError,
  withRegistry,
} from './proto-registry.mjs';
import { assertDirFree, commitProto } from './proto-write.mjs';

const dirOf = (root, kind) => path.join(root, 'prototypes', kind);

/** 一个新名字：`名字 副本`，占了就 `名字 副本 2`、`… 3`。 */
export function nextCopyKind(kind, taken) {
  const base = `${kind} 副本`;
  if (!taken.has(base)) return base;
  for (let n = 2; n < 100; n += 1) {
    const next = `${base} ${n}`;
    if (!taken.has(next)) return next;
  }
  throw new ProjectOpError('副本名字用完了', [{ path: 'kind', message: '已经有 99 份副本：先删几份' }], 409);
}

/** 复制一份素材（目录 + 登记表），返回新名字与它的相对路径。 */
export async function duplicateProto(rootDir, { kind }) {
  const root = path.resolve(rootDir);
  const scene = await readProject(root);
  const taken = new Set(kindsOf(scene.project));
  idOk(kind);
  if (!taken.has(kind)) protoError.missing(kind);
  const next = nextCopyKind(kind, taken);
  const to = dirOf(root, next);
  await assertDirFree(to);

  await cp(dirOf(root, kind), to, { recursive: true });
  const proto = scene.prototypes.find((item) => item.proto.kind === kind)?.proto;
  if (proto === undefined) throw protoError.outOfSync(kind);
  // 目录里的 proto.json 自己还写着旧 kind：复制品必须改成新名，否则"目录名 ≠ kind"。
  const copied = checkProto({ ...proto, kind: next }, fileOf(next), '副本过不了 schema');
  await commitProto(root, { kind: next, doc: copied, project: appendProto(scene.project, next), dir: to });
  return { ok: true, kind: next, file: fileOf(next) };
}

/** 重命名素材：目录、`proto.json` 的 kind、登记表三处同名。 */
export async function renameProto(rootDir, { kind, next }) {
  const root = path.resolve(rootDir);
  const scene = await readProject(root);
  const taken = new Set(kindsOf(scene.project));
  idOk(kind);
  idOk(next);
  if (!taken.has(kind)) protoError.missing(kind);
  if (taken.has(next)) protoError.taken(next);
  const from = dirOf(root, kind);
  const to = dirOf(root, next);
  const proto = scene.prototypes.find((item) => item.proto.kind === kind)?.proto;
  if (proto === undefined) throw protoError.outOfSync(kind);

  await renameDir(from, to);
  try {
    const moved = checkProto({ ...proto, kind: next }, fileOf(next), '改名后的原型过不了 schema');
    const prototypes = scene.project.prototypes.map((file) => (file === fileOf(kind) ? fileOf(next) : file));
    await writeDoc(root, fileOf(next), moved);
    await writeDoc(root, 'project.json', checkProject(withRegistry(scene.project, prototypes)));
  } catch (error) {
    await renameDir(to, from).catch(() => undefined);
    throw error;
  }
  return { ok: true, kind: next, file: fileOf(next) };
}

/** 删除素材：先摘登记表再删目录；目录删不掉就把登记表写回去。 */
export async function deleteProto(rootDir, { kind }) {
  const root = path.resolve(rootDir);
  const scene = await readProject(root);
  const taken = new Set(kindsOf(scene.project));
  idOk(kind);
  if (!taken.has(kind)) protoError.missing(kind);
  if (scene.project.prototypes.length <= 1) {
    throw new ProjectOpError('删不了最后一份素材', [{ path: 'project.json', message: '工程至少留一份素材；要清空请新建工程' }], 409);
  }
  const stripped = checkProject(withRegistry(scene.project, scene.project.prototypes.filter((file) => file !== fileOf(kind))));
  await writeDoc(root, 'project.json', stripped);
  try {
    await rm(dirOf(root, kind), { recursive: true, force: true });
  } catch (error) {
    await writeDoc(root, 'project.json', scene.project).catch(() => undefined);
    throw error;
  }
  return { ok: true, kind, remaining: stripped.prototypes.length };
}

/**
 * 导入一份 draw 骨架（M4-04）：`mirror` 骨/挂点展开、`limit` 取反，然后按 createProto 的
 * 纪律落盘——整份 draw 角色工程走 `protoFromDrawProject`（骨 + 层 + 部件 + 权重 + IK）；
 * 只有顶层 bones/sockets 的旧 rig 文件仍走 `protoFromDrawRig`（`parts` 留空）。
 * @param {string} rootDir
 * @param {{ kind?: string, draw: any }} options `kind` 缺省取 `draw.kind`
 */
export async function importDrawProto(rootDir, { kind, draw }) {
  const root = path.resolve(rootDir);
  const scene = await readProject(root);
  const taken = new Set(kindsOf(scene.project));
  const target = idOk((kind ?? draw?.kind ?? '').trim());
  if (taken.has(target)) protoError.taken(target);
  const input = { ...draw, kind: target };
  const checked = Array.isArray(draw?.layers) || draw?.skeleton !== undefined
    ? protoFromDrawProject(input)
    : protoFromDrawRig(input);
  if (!checked.ok) throw new ProjectOpError('draw 原型过不了 schema', checked.errors, 400);
  const dir = dirOf(root, target);
  await assertDirFree(dir);
  await commitProto(root, { kind: target, doc: checked.data, project: appendProto(scene.project, target), dir });
  return {
    ok: true,
    kind: target,
    file: fileOf(target),
    bones: checked.data.bones.length,
    parts: checked.data.parts.length,
    layers: checked.data.layers.length,
  };
}
