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
  /** 后端响应状态码（409 = 乐观锁撞了）；拿不到就是 undefined。 */
  readonly status?: number;

  constructor(message: string, issues: readonly { path: string; message: string }[] = [], status?: number) {
    super(message);
    this.name = 'SceneError';
    this.issues = issues;
    this.status = status;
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

/**
 * 一条 JSON 命令：`POST route`，`{ok:true, ...}` 才返回 body，其余一律抛 `SceneError`。
 *
 * 收敛的理由：`/op`、`/proto`、`/proto/duplicate|rename|delete` 四类路由的回包形状一致
 * （`{ok, errors[]}`），以前每处各写一遍"拼头 → fetch → 判 ok → 拼脚"。这里只负责
 * **一次请求 + 统一错误**，重读 scene 是调用方的事（有的命令不需要）。
 */
export async function postJson(
  target: WriterTarget,
  route: string,
  payload: unknown,
): Promise<Record<string, unknown>> {
  const response = await fetch(`${target.base}${route}`, {
    method: 'POST',
    headers: { ...headersOf(target), 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = (await response.json().catch(() => ({}))) as {
    ok?: boolean;
    errors?: { path: string; message: string }[];
  };
  if (!response.ok || body.ok !== true) throw new SceneError(`${route} ${response.status}`, body.errors ?? [], response.status);
  return body as unknown as Record<string, unknown>;
}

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
  const body = await postJson(target, '/op', base === undefined ? { file, doc } : { file, doc, base });
  const ms = elapsed(start);
  return {
    doc: body.doc ?? doc,
    ms,
    hash: typeof body.hash === 'string' ? body.hash : '',
  };
}
