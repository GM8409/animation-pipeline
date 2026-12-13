// M3-09 参考图 · `project.json` 的写盘出口（与 `commit-proto.ts` 同一条纪律：
// **写回的是后端校验过的那份**，不用本地）。
//
// 为什么单独一个文件：`commit.ts` 管 clip、`commit-proto.ts` 管原型，第三份文档（工程）
// 之前只在"打开工程"里被写；参考图是第一条"在绘画台里改工程级元数据"的路径，
// 给它一个明确出口，比在钩子里直接 `postDoc('project.json', ...)` 更容易查。
import type { Project } from '../../contract/schema/project.ts';
import { ProjectSchema } from '../../contract/schema/index.ts';
import { validate } from '../../contract/validate.ts';
import { markWritten } from './last-write.ts';
import { postDoc } from '../store/dispatch.ts';
import type { WriterTarget } from '../store/dispatch.ts';

export interface ProjectResult {
  readonly project: Project;
  readonly ms: number;
  readonly hash: string;
}

export async function commitProject(
  target: WriterTarget,
  project: Project,
  base?: string,
): Promise<ProjectResult> {
  const posted = await postDoc(target, 'project.json', project, base);
  markWritten('project.json');
  const checked = validate<Project>(ProjectSchema, posted.doc, 'project.json');
  if (!checked.ok) throw new Error(`project.json 写回后校验失败：${JSON.stringify(checked.errors)}`);
  return { project: checked.data, ms: posted.ms, hash: posted.hash };
}
