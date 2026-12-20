// B3a · 命令 → op → 重新 load（arch-4 G6）
//
// 这一层只做 HTTP 与校验，不碰 React、不碰 DOM。坞里拿到的是"落盘之后的 scene"，
// 不是"我猜它变成什么了"——同一个函数既给拖拽用，也给数值输入用。
//
// 为什么每个请求都带 `X-Project-Root`：后端不存状态（A8），"现在编辑哪个工程"
// 是前端会话里的事（G11 会话档），路由层不接受"上次打开的那个"这种隐含输入。
import type { Project } from '../../contract/schema/project.ts';
import type { Prototype } from '../../contract/schema/prototype.ts';
import { ProjectSchema, PrototypeSchema } from '../../contract/schema/index.ts';
import { validate } from '../../contract/validate.ts';

export interface Scene {
  readonly project: Project;
  readonly prototypes: Prototype[];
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

/** writer 回的 `{ project, prototypes: [{path, proto}] }` → 校验过的两份。 */
const toScene = (raw: {
  project: unknown;
  prototypes: { path: string; proto: unknown }[];
}): Scene => {
  return {
    project: checked<Project>(ProjectSchema, raw.project, 'project.json'),
    prototypes: raw.prototypes.map((entry) => checked<Prototype>(PrototypeSchema, entry.proto, entry.path)),
  };
};

const headersOf = (target: WriterTarget): Record<string, string> => ({ 'x-project-root': target.root });

const elapsed = (start: number): number => Math.round((performance.now() - start) * 10) / 10;

const queryOf = (query: Record<string, string>): string => {
  const qs = new URLSearchParams(query).toString();
  return qs === '' ? '' : `?${qs}`;
};

type JsonEnvelope = { ok?: boolean; errors?: { path: string; message: string }[] };

/** 统一回包判定：非 2xx 或 `ok !== true` 一律抛 `SceneError`（带状态码与后端第一条原话）。 */
const ensureOk = (route: string, response: Response, body: JsonEnvelope): void => {
  const first = body.errors?.[0]?.message;
  if (!response.ok || body.ok !== true) {
    throw new SceneError(`${route} ${response.status}${first === undefined ? '' : `：${first}`}`, body.errors ?? [], response.status);
  }
};

/**
 * 一条 JSON 命令：`POST route`，`{ok:true, ...}` 才返回 body，其余一律抛 `SceneError`。
 *
 * 收敛的理由：`/op`、`/undo`、`/proto`、`/proto/duplicate|rename|delete` 等路由的回包形状一致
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
  const body = (await response.json().catch(() => ({}))) as JsonEnvelope;
  ensureOk(route, response, body);
  return body as unknown as Record<string, unknown>;
}

/** 读一条 JSON `GET route`（如 `/doc?file=…`）：与 `postJson` 同一套回包判定与错误口径。 */
export async function getJson(
  target: WriterTarget,
  route: string,
  query: Record<string, string> = {},
): Promise<Record<string, unknown>> {
  const response = await fetch(`${target.base}${route}${queryOf(query)}`, { headers: headersOf(target) });
  const body = (await response.json().catch(() => ({}))) as JsonEnvelope;
  ensureOk(route, response, body);
  return body as unknown as Record<string, unknown>;
}

/** 上传二进制资产（`POST /asset?dir=…`）：不抛错，失败交一句人话给界面。 */
export async function postBlob(
  target: WriterTarget,
  route: string,
  query: Record<string, string>,
  blob: Blob,
  type?: string,
): Promise<{ readonly path: string | null; readonly error: string | null }> {
  const response = await fetch(`${target.base}${route}${queryOf(query)}`, {
    method: 'POST',
    headers: { ...headersOf(target), 'content-type': type ?? (blob.type || 'application/octet-stream') },
    body: blob,
  });
  const body = (await response.json().catch(() => ({}))) as JsonEnvelope & { path?: unknown };
  if (!response.ok || body.ok !== true || typeof body.path !== 'string') {
    return { path: null, error: body.errors?.[0]?.message ?? `HTTP ${response.status}` };
  }
  return { path: body.path, error: null };
}

/** DELETE 一条路由（如删资产）：网络 / 非 2xx 都按失败吞掉，只回布尔。 */
export async function deleteRoute(target: WriterTarget, route: string, query: Record<string, string>): Promise<boolean> {
  try {
    const response = await fetch(`${target.base}${route}${queryOf(query)}`, { method: 'DELETE', headers: headersOf(target) });
    return response.ok;
  } catch {
    return false;
  }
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
