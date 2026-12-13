// M4-01～03 · 素材（原型）的复制 / 删除 / 重命名 —— draw 的"工程"就是这里的**素材**
//
// draw 一个工程 = 一个角色（`src/project.js` 的 duplicateProject / deleteProject、
// `src/ui/titlebar.js` 的 renameProject），那三件事搬到本工程对应的是 `prototypes/<kind>/`，
// 不是 `project.json` 那一层（那层装着多份素材、clip、输出，是"片子"）。
//
// 三条命令都按 createProto 的纪律办：**先校验 → 再动磁盘 → 最后写登记表**，失败就回滚到
// "要么都成、要么什么都没发生"，不留"存在但未登记"的目录。
import { cp, mkdir, readdir, rename as renameDir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { PrototypeSchema } from '../contract/schema/prototype.ts';
import { ProjectSchema } from '../contract/schema/project.ts';
import { validate } from '../contract/validate.ts';
import { writeDoc } from './write.mjs';
import { readProject } from './read.mjs';
import { protoFromDrawRig } from './draw-import.mjs';
import { ProjectOpError } from './projectops.mjs';

/**
 * 素材名 = 一个目录名。**不能用 IdSchema**：它只禁空白，而"arm 副本"里就有空格
 * （draw 的副本标签是 `名字 + ' 副本'`，照抄就得允许空格）；反过来它放行 `a/b`，
 * 那会让 `prototypes/<kind>/` 变成两层目录。所以这里只禁"不是一层目录名"的东西。
 */
const idOk = (kind) => {
  const ok =
    typeof kind === 'string' &&
    kind.length > 0 &&
    kind.trim() === kind &&
    kind !== '.' &&
    kind !== '..' &&
    !/[\\/\u0000-\u001f]/.test(kind);
  if (!ok) {
    throw new ProjectOpError('素材名不合法', [{ path: 'kind', message: '素材名必须是非空的一层目录名：不能含 / 或 \\，不能首尾带空格' }], 400);
  }
  return kind;
};

/** 登记表里"这个素材目录"的唯一合法形态：`prototypes/<kind>/proto.json`。 */
const fileOf = (kind) => `prototypes/${kind}/proto.json`;

const kindsOf = (project) => project.prototypes.map((file) => path.basename(path.dirname(file)));

const withRegistry = (project, prototypes) => ({ ...project, prototypes });

function checkProject(project) {
  const checked = validate(ProjectSchema, project, 'project.json');
  if (!checked.ok) throw new ProjectOpError('登记表过不了 schema', checked.errors, 400);
  return checked.data;
}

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
  if (!taken.has(kind)) {
    throw new ProjectOpError(`没有素材 "${kind}"`, [{ path: 'project.json', message: '登记表里没有这个名字' }], 404);
  }
  const next = nextCopyKind(kind, taken);
  const from = path.join(root, 'prototypes', kind);
  const to = path.join(root, 'prototypes', next);
  if (existsSync(to) && (await readdir(to)).length > 0) {
    throw new ProjectOpError('目标目录不是空的', [{ path: to, message: '同名目录已有内容：不覆盖别人的东西' }], 409);
  }

  await cp(from, to, { recursive: true });
  try {
    // 目录里的 proto.json 自己还写着旧 kind：复制品必须改成新名，否则"目录名 ≠ kind"。
    const proto = scene.prototypes.find((item) => item.proto.kind === kind)?.proto;
    if (proto === undefined) throw new ProjectOpError('登记表与目录不同步', [{ path: fileOf(kind), message: '收录了目录却没有读进原型' }], 500);
    const copied = validate(PrototypeSchema, { ...proto, kind: next }, fileOf(next));
    if (!copied.ok) throw new ProjectOpError('副本过不了 schema', copied.errors, 400);
    await writeDoc(root, fileOf(next), copied.data);
    const project = checkProject(withRegistry(scene.project, [...scene.project.prototypes, fileOf(next)]));
    await writeDoc(root, 'project.json', project);
  } catch (error) {
    await rm(to, { recursive: true, force: true });
    throw error;
  }
  return { ok: true, kind: next, file: fileOf(next) };
}

/** 重命名素材：目录、`proto.json` 的 kind、登记表三处同名。 */
export async function renameProto(rootDir, { kind, next }) {
  const root = path.resolve(rootDir);
  const scene = await readProject(root);
  const taken = new Set(kindsOf(scene.project));
  idOk(kind);
  idOk(next);
  if (!taken.has(kind)) {
    throw new ProjectOpError(`没有素材 "${kind}"`, [{ path: 'project.json', message: '登记表里没有这个名字' }], 404);
  }
  if (taken.has(next)) {
    throw new ProjectOpError(`素材 "${next}" 已经有了`, [{ path: 'project.json', message: '同一个工程里素材名不能重复' }], 409);
  }
  const from = path.join(root, 'prototypes', kind);
  const to = path.join(root, 'prototypes', next);
  const proto = scene.prototypes.find((item) => item.proto.kind === kind)?.proto;
  if (proto === undefined) throw new ProjectOpError('登记表与目录不同步', [{ path: fileOf(kind), message: '收录了目录却没有读进原型' }], 500);

  await renameDir(from, to);
  try {
    const moved = validate(PrototypeSchema, { ...proto, kind: next }, fileOf(next));
    if (!moved.ok) throw new ProjectOpError('改名后的原型过不了 schema', moved.errors, 400);
    await writeDoc(root, fileOf(next), moved.data);
    const prototypes = scene.project.prototypes.map((file) => (file === fileOf(kind) ? fileOf(next) : file));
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
  if (!taken.has(kind)) {
    throw new ProjectOpError(`没有素材 "${kind}"`, [{ path: 'project.json', message: '登记表里没有这个名字' }], 404);
  }
  if (scene.project.prototypes.length <= 1) {
    throw new ProjectOpError('删不了最后一份素材', [{ path: 'project.json', message: '工程至少留一份素材；要清空请新建工程' }], 409);
  }
  const dir = path.join(root, 'prototypes', kind);
  const stripped = checkProject(withRegistry(scene.project, scene.project.prototypes.filter((file) => file !== fileOf(kind))));
  await writeDoc(root, 'project.json', stripped);
  try {
    await rm(dir, { recursive: true, force: true });
  } catch (error) {
    await writeDoc(root, 'project.json', scene.project).catch(() => undefined);
    throw error;
  }
  return { ok: true, kind, remaining: stripped.prototypes.length };
}

/**
 * 导入一份 draw 骨架（M4-04）：`mirror` 骨/挂点展开、`limit` 取反，然后按 createProto 的
 * 纪律落盘——**只搬骨架，部件留空**（draw 的 shape → 我们的 `parts` + `box` 是迁移的活，
 * 放在 M5，不在这条里假装做完）。
 * @param {string} rootDir
 * @param {{ kind?: string, draw: any }} options `kind` 缺省取 `draw.kind`
 */
export async function importDrawProto(rootDir, { kind, draw }) {
  const root = path.resolve(rootDir);
  const scene = await readProject(root);
  const taken = new Set(kindsOf(scene.project));
  const target = idOk((kind ?? draw?.kind ?? '').trim());
  if (taken.has(target)) {
    throw new ProjectOpError(`素材 "${target}" 已经有了`, [{ path: 'project.json', message: '同一个工程里素材名不能重复' }], 409);
  }
  const checked = protoFromDrawRig({ ...draw, kind: target });
  if (!checked.ok) throw new ProjectOpError('draw 原型过不了 schema', checked.errors, 400);
  const file = fileOf(target);
  const dir = path.join(root, 'prototypes', target);
  if (existsSync(dir) && (await readdir(dir)).length > 0) {
    throw new ProjectOpError('目标目录不是空的', [{ path: dir, message: '这个素材目录已有内容：不覆盖别人的东西' }], 409);
  }
  await mkdir(dir, { recursive: true });
  try {
    await writeDoc(root, file, checked.data);
    const project = checkProject(withRegistry(scene.project, [...scene.project.prototypes, file]));
    await writeDoc(root, 'project.json', project);
  } catch (error) {
    await rm(dir, { recursive: true, force: true });
    throw error;
  }
  return { ok: true, kind: target, file, bones: checked.data.bones.length };
}
