// B3a · 命令 → op → 重新 load（arch-4 G6）
//
// 这一层只做 HTTP 与校验，不碰 React、不碰 DOM。坞里拿到的是"落盘之后的 scene"，
// 不是"我猜它变成什么了"——同一个函数既给拖拽用，也给数值输入用。
//
// 为什么每个请求都带 `X-Project-Root`：后端不存状态（A8），"现在编辑哪个工程"
// 是前端会话里的事（G11 会话档），路由层不接受"上次打开的那个"这种隐含输入。
import type { Clip } from '../../contract/schema/clip.ts';
import type { Project } from '../../contract/schema/project.ts';
import type { Prototype } from '../../contract/schema/prototype.ts';
import { ClipSchema, ProjectSchema, PrototypeSchema } from '../../contract/schema/index.ts';
import { validate } from '../../contract/validate.ts';

export interface Scene {
  readonly project: Project;
  readonly clips: Clip[];
  readonly prototypes: Prototype[];
  /**
   * 组表：成员 id → 整组成员（含自己）。由各 clip 的 `groups` 摊平而来。
   *
   * 为什么摊平而不是让调用方去翻 clip：`session.select` 是纯函数、只该认"这一堆 id 属于谁"，
   * 让指针层每点一下都去找"当前是哪一段、那段有没有组"会把段的归属漏进交互层。
   * 组不跨段（schema 已保证），所以摊平不会撞车。
   */
  readonly groups: ReadonlyMap<string, readonly string[]>;
}

export interface WriterTarget {
  /** writer 的根，例如 `http://127.0.0.1:5174`。 */
  readonly base: string;
  /** 工程根（绝对路径），随每个请求发出去。 */
  readonly root: string;
}

export class SceneError extends Error {
  readonly issues: readonly { path: string; message: string }[];

  constructor(message: string, issues: readonly { path: string; message: string }[] = []) {
    super(message);
    this.name = 'SceneError';
    this.issues = issues;
  }
}

const checked = <T>(schema: Parameters<typeof validate<T>>[0], raw: unknown, file: string): T => {
  const result = validate<T>(schema, raw, file);
  if (!result.ok) throw new SceneError(`${file} 不合法`, result.errors);
  return result.data;
};

/** writer 回的 `{ project, clips, prototypes: [{path, proto}] }` → 校验过的三份。 */
const toScene = (raw: {
  project: unknown;
  clips: unknown[];
  prototypes: { path: string; proto: unknown }[];
}): Scene => {
  const clips = raw.clips.map((clip, index) => checked<Clip>(ClipSchema, clip, `clips[${index}]`));
  const groups = new Map<string, readonly string[]>();
  for (const clip of clips) {
    for (const group of clip.groups ?? []) {
      for (const id of group.ids) groups.set(id, group.ids);
    }
  }
  return {
    project: checked<Project>(ProjectSchema, raw.project, 'project.json'),
    clips,
    prototypes: raw.prototypes.map((entry) => checked<Prototype>(PrototypeSchema, entry.proto, entry.path)),
    groups,
  };
};

const headersOf = (target: WriterTarget): Record<string, string> => ({ 'x-project-root': target.root });

const elapsed = (start: number): number => Math.round((performance.now() - start) * 10) / 10;

export interface Loaded {
  readonly scene: Scene;
  /** 往返耗时（ms）。假设 2 要的就是这个数，顺手带出来。 */
  readonly ms: number;
  /**
   * 每个文件的内容 hash（项目根相对路径 → sha256）。
   * `/scene` 顺手给出来，`/op` 的 `base` 乐观锁就用它：读与写之间的版本由同一个数说清。
   */
  readonly hashes: Readonly<Record<string, string>>;
}

export async function loadScene(target: WriterTarget, signal?: AbortSignal): Promise<Loaded> {
  const start = performance.now();
  const response = await fetch(`${target.base}/scene`, { headers: headersOf(target), signal });
  const text = await response.text();
  if (!response.ok) {
    throw new SceneError(`GET /scene ${response.status}`, [{ path: '/scene', message: text.slice(0, 400) }]);
  }
  const raw = JSON.parse(text) as Parameters<typeof toScene>[0] & { hashes?: Record<string, string> };
  return { scene: toScene(raw), ms: elapsed(start), hashes: raw.hashes ?? {} };
}

export interface Posted {
  /** 写盘后的整份文档（writer 回 `{ ok, hash, bak, doc }`）——用它更新内存，不多发一次 GET。 */
  readonly doc: unknown;
  readonly ms: number;
  /** 写完之后的文件 hash：下一次写要拿它当 `base`。 */
  readonly hash: string;
}

/**
 * 整份文档落盘。`base` 是乐观锁：带上上次读到的哈希，别处改过就 409，这里原样抛出。
 *
 * **不做节流**：调用方（拖拽结束 / 数值提交）保证一次交互一次调用。
 */
export async function postDoc(
  target: WriterTarget,
  file: string,
  doc: unknown,
  base?: string,
): Promise<Posted> {
  const start = performance.now();
  const response = await fetch(`${target.base}/op`, {
    method: 'POST',
    headers: { ...headersOf(target), 'content-type': 'application/json' },
    body: JSON.stringify(base === undefined ? { file, doc } : { file, doc, base }),
  });
  const body = (await response.json()) as {
    ok?: boolean;
    doc?: unknown;
    hash?: string;
    errors?: { path: string; message: string }[];
  };
  if (!response.ok || body.ok !== true) {
    throw new SceneError(`POST /op ${response.status}`, body.errors ?? []);
  }
  return { doc: body.doc ?? doc, ms: elapsed(start), hash: body.hash ?? '' };
}

/**
 * 建一份空白素材（writer 的 `POST /proto`）。**只建骨架**：0 骨 0 部件，不碰画布。
 *
 * 为什么不是"拼一份 proto 再 postDoc"：登记表（`project.json.prototypes`）与素材文件必须
 * 一起落地，两份文档在客户端拼就是两个 op、两次可能失败中的一次——那是"存在但未登记"。
 * 所以这件事只有 writer 能保证原子性，宿主只发一条命令、再重读 scene。
 */
export async function createProto(
  target: WriterTarget,
  kind?: string,
): Promise<{ /** 素材名（= `prototypes/` 下的目录名）。 */ readonly kind: string; /** 工程根相对路径。 */ readonly file: string }> {
  const response = await fetch(`${target.base}/proto`, {
    method: 'POST',
    headers: { ...headersOf(target), 'content-type': 'application/json' },
    body: JSON.stringify(kind === undefined ? {} : { kind }),
  });
  const body = (await response.json()) as {
    ok?: boolean;
    kind?: string;
    file?: string;
    errors?: { path: string; message: string }[];
  };
  if (!response.ok || body.ok !== true || body.kind === undefined || body.file === undefined) {
    throw new SceneError(`POST /proto ${response.status}`, body.errors ?? []);
  }
  return { kind: body.kind, file: body.file };
}
