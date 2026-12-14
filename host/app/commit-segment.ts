// 加段 / 删段的**写盘出口**（两次 `/op`，顺序固定）。
//
// 加一段 = 两个文件一起变：先落 `clips/<id>.json`，再改 `project.json` 的登记表。
// 顺序不能反：登记了但文件不在，下一次 `/scene` 整个工程都读不出来（`readProject` 会抛），
// 反过来最坏只是磁盘上多一个没人登记的孤儿文件。
//
// 撤销：**记 `project.json` 的上一版**。撤销后登记表回退，孤儿文件仍在磁盘但谁也读不到；
// 再撤销回来也不会去"删文件"——撤销栈只写文档，不认"把文件变出来/变没"这件事。
import type { Clip } from '../../contract/schema/clip.ts';
import type { Project } from '../../contract/schema/project.ts';
import { ProjectSchema } from '../../contract/schema/index.ts';
import { validate } from '../../contract/validate.ts';
import { markWritten } from './last-write.ts';
import { recordStep } from './history.ts';
import { postDoc } from '../store/dispatch.ts';
import type { WriterTarget } from '../store/dispatch.ts';
import { appendSegment, dropSegment, segmentFile } from './patch-segment.ts';

const PROJECT_FILE = 'project.json';

export interface SegmentCommit {
  /** 写回的那份 `project.json`（后端校验过，不是本地拼的）。 */
  readonly project: Project;
  /** 加段时是新段那份 clip；删段时为 null。 */
  readonly clip: Clip | null;
  /** 新 clip 文件的 hash（加段才有）：下一次改这段的 clip 拿它当 `base`。 */
  readonly clipHash: string | null;
  /** `project.json` 写回后的 hash：下一次改段表拿它当 `base`。 */
  readonly projectHash: string;
  /** 两次 `/op` 加起来。 */
  readonly ms: number;
}

const checkProject = (raw: unknown): Project => {
  const checked = validate<Project>(ProjectSchema, raw, PROJECT_FILE);
  if (!checked.ok) throw new Error(`${PROJECT_FILE} 写回后校验失败：${JSON.stringify(checked.errors)}`);
  return checked.data;
};

/**
 * 加一段。`base` 是 `project.json` 的乐观锁；新 clip 文件不存在，所以它那边不传 base
 * （传了会撞"期望 null、当前 null"这种无意义的比较，`base` 的语义是"我读到的是哪一版"）。
 */
export async function commitAddSegment(
  target: WriterTarget,
  project: Project,
  clip: Clip,
  base?: string,
): Promise<SegmentCommit> {
  const clipFile = segmentFile(clip.id);
  const wroteClip = await postDoc(target, clipFile, clip);
  markWritten(clipFile);

  const posted = await postDoc(target, PROJECT_FILE, appendSegment(project, clip.id), base);
  markWritten(PROJECT_FILE);
  recordStep(target.root, [{ file: PROJECT_FILE, doc: project }]);
  return {
    project: checkProject(posted.doc),
    clip,
    clipHash: wroteClip.hash === '' ? null : wroteClip.hash,
    projectHash: posted.hash,
    // 两次往返相加会带出 113.19999999999999 这种尾巴：两个各自取整到 0.1 的数相加仍可能不干净。
    ms: Math.round((wroteClip.ms + posted.ms) * 10) / 10,
  };
}

/** 删一段：只摘登记，不删文件（理由见文件头）。 */
export async function commitRemoveSegment(
  target: WriterTarget,
  project: Project,
  id: string,
  base?: string,
): Promise<SegmentCommit> {
  const next = dropSegment(project, id);
  const posted = await postDoc(target, PROJECT_FILE, next, base);
  markWritten(PROJECT_FILE);
  recordStep(target.root, [{ file: PROJECT_FILE, doc: project }]);
  return { project: checkProject(posted.doc), clip: null, clipHash: null, projectHash: posted.hash, ms: posted.ms };
}