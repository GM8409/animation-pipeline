// 素材"名字 + 登记表"的判据（P1 ⑧）。只做判定，不碰磁盘——落盘在 `proto-write.mjs`。
//
// 收敛前 `createProto` / `duplicateProto` / `renameProto` / `deleteProto` / `importDrawProto`
// 各抄了一遍：同样的 8 种 404/409/400 话术、同样的 `prototypes/<kind>/proto.json` 拼法。
import path from 'node:path';
import { ProtoKindSchema } from '../contract/schema/primitives.ts';
import { ProjectSchema, PrototypeSchema } from '../contract/schema/index.ts';
import { validate } from '../contract/validate.ts';
import { ProjectOpError } from './op-error.mjs';

/** 登记表里"这个素材"的唯一合法形态。 */
export const fileOf = (kind) => `prototypes/${kind}/proto.json`;

/** 素材名 = `prototypes/` 下一层目录名；规则在 contract，这里只翻成 400。 */
export function idOk(kind) {
  const parsed = ProtoKindSchema.safeParse(kind);
  if (!parsed.success) {
    throw new ProjectOpError(
      '素材名不合法',
      [{ path: 'kind', message: '素材名必须是非空的一层目录名：不能含 / 或 \\，不能首尾带空格' }],
      400,
    );
  }
  return parsed.data;
}

export const kindsOf = (project) => project.prototypes.map((file) => path.basename(path.dirname(file)));

export const withRegistry = (project, prototypes) => ({ ...project, prototypes });

export const appendProto = (project, kind) => withRegistry(project, [...project.prototypes, fileOf(kind)]);

/** 登记表整份校验：过不了就是 400（谁写坏都在这拦住）。 */
export function checkProject(project) {
  const checked = validate(ProjectSchema, project, 'project.json');
  if (!checked.ok) throw new ProjectOpError('登记表过不了 schema', checked.errors, 400);
  return checked.data;
}

/** 素材文件校验：过不了给 message（不同 op 的话术不同）。 */
export function checkProto(doc, at, message) {
  const checked = validate(PrototypeSchema, doc, at);
  if (!checked.ok) throw new ProjectOpError(message, checked.errors, 400);
  return checked.data;
}

/** 五处 op 共用的三种拒绝：404 没这份 / 409 重名 / 500 登记表与目录不同步。 */
export const protoError = {
  missing(kind) {
    throw new ProjectOpError(`没有素材 "${kind}"`, [{ path: 'project.json', message: '登记表里没有这个名字' }], 404);
  },
  taken(kind) {
    throw new ProjectOpError(`素材 "${kind}" 已经有了`, [{ path: 'project.json', message: '同一个工程里素材名不能重复' }], 409);
  },
  outOfSync(kind) {
    throw new ProjectOpError(
      '登记表与目录不同步',
      [{ path: fileOf(kind), message: '收录了目录却没有读进原型' }],
      500,
    );
  },
};
