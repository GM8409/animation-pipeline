// B3d · 工程层：只看目录、只建空目录、只导出/另存（writer 的 `/fs` `/init` `/export`）
//
// 这一层**不碰文档**：它没有 clip、没有行为，也就没法"顺手改一下"。文档层只有
// `dispatch.ts` 一条路（G6）。分开的另一个理由：`/fs` `/init` 在还没打开工程时就要能用，
// 那时候 `X-Project-Root` 根本不存在。
//
// 也不碰 `showDirectoryPicker`：远程 Linux 上它选的是客户端磁盘（已知坑 5）。所有目录
// 都从 `/fs` 列出来，路径是**服务器上的**路径。
//
// `base` 由调用方给（壳拿着 `readWriter()`）：这一层不读会话、不碰 `location`，
// 否则它就成了第二个"当前编辑哪个工程"的答案。
const DEFAULT_BASE = 'http://127.0.0.1:5174';

export interface DirEntry {
  readonly name: string;
  /** 这个子目录里已经有 `project.json`（可以直接打开）。 */
  readonly hasProject: boolean;
}

export interface Listing {
  /** 服务器上的绝对路径（不是相对 fsRoot 的）。界面显示与面包屑都用它。 */
  readonly path: string;
  /** 盘根时为 null：界面据此禁掉"上一级"，而不是造一个会被 400 拒掉的路径。 */
  readonly parent: string | null;
  readonly isProject: boolean;
  /** 目录为空 → 可以在这里新建工程（`/init` 只写空目录）。 */
  readonly canInit: boolean;
  readonly entries: readonly DirEntry[];
}

const headers = (): Record<string, string> => ({ 'x-project-root': '' });

const fail = (where: string, body: { errors?: { path: string; message: string }[] }): Error =>
  new Error(
    `${where}：${(body.errors ?? [{ path: where, message: '没有给出原因' }])
      .map((issue) => `${issue.path} ${issue.message}`)
      .join('；')}`,
  );

export async function listDir(at: string | null, base = DEFAULT_BASE): Promise<Listing> {
  const query = at === null ? '' : `?path=${encodeURIComponent(at)}`;
  const response = await fetch(`${base}/fs${query}`, { headers: headers() });
  const body = (await response.json()) as Listing & { ok?: boolean; errors?: { path: string; message: string }[] };
  if (!response.ok || body.ok !== true) throw fail('GET /fs', body);
  return { path: body.path, parent: body.parent, isProject: body.isProject, canInit: body.canInit, entries: body.entries };
}

/** 空目录里建工程。`/init` 对非空目录一律 409，这里不预先判：让后端的理由原话传上来。 */
export async function initProject(dir: string, title: string, base = DEFAULT_BASE): Promise<{ dir: string }> {
  const response = await fetch(`${base}/init`, {
    method: 'POST',
    headers: { ...headers(), 'content-type': 'application/json' },
    body: JSON.stringify({ dir, title }),
  });
  const body = (await response.json()) as { ok?: boolean; dir?: string; errors?: { path: string; message: string }[] };
  if (!response.ok || body.ok !== true) throw fail('POST /init', body);
  return { dir: body.dir ?? dir };
}

export type ExportMode = 'html-video' | 'html-ppt' | 'project';

export interface HtmlExportResult {
  readonly ok: true;
  readonly mode: 'html-video' | 'html-ppt';
  readonly player: 'video' | 'ppt';
  /** 产物绝对路径。 */
  readonly out: string;
  /** 文件名（如 ppt-demo-ppt.html）。 */
  readonly file: string;
  /** 相对工程根的路径（如 dist/ppt-demo-ppt.html）。 */
  readonly rel: string;
  readonly bytes: number;
  readonly assets: number;
}

/** 成片编译：把当前工程编译成单个 HTML，写入工程 dist/（图片/脚本/样式全内联）。 */
export async function exportFilmHtml(
  player: 'video' | 'ppt',
  root: string,
  base = DEFAULT_BASE,
): Promise<HtmlExportResult> {
  const mode: HtmlExportResult['mode'] = player === 'ppt' ? 'html-ppt' : 'html-video';
  const response = await fetch(`${base}/export`, {
    method: 'POST',
    headers: { ...headers(), 'content-type': 'application/json', 'x-project-root': root },
    body: JSON.stringify({ mode }),
  });
  const body = (await response.json()) as Partial<HtmlExportResult> & { ok?: boolean; errors?: { path: string; message: string }[] };
  if (!response.ok || body.ok !== true) throw fail('POST /export', body);
  return body as HtmlExportResult;
}

/**
 * `project` = 另存整份工程（writer 会拒"目标在工程自己里面"和"目标非空"）；
 * `html-video` / `html-ppt` = 成片编译单 HTML（详见 exportFilmHtml）。
 */
export async function exportAt(
  mode: ExportMode,
  out: string,
  root: string,
  base = DEFAULT_BASE,
): Promise<{ out: string }> {
  const response = await fetch(`${base}/export`, {
    method: 'POST',
    headers: { ...headers(), 'content-type': 'application/json', 'x-project-root': root },
    body: JSON.stringify(mode === 'project' ? { mode, out } : { mode }),
  });
  const body = (await response.json()) as { ok?: boolean; out?: string; errors?: { path: string; message: string }[] };
  if (!response.ok || body.ok !== true) throw fail('POST /export', body);
  return { out: body.out ?? out };
}
