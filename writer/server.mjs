// B0b1 / B0b2 · 路由装配：工程层 OPTIONS / GET /fs / POST /init 在 root 解析之前（routes-project.mjs），
// 文档层 GET /scene · POST /op · POST /undo 与资产 /asset、proto×4、/export 在之后（routes-doc.mjs）。
//
// 两层的分界不是"读还是写"，是**进不进撤销**：文档层进（.bak），工程层不进（arch-5 I9 第 7 条）。
// 后端不存状态（A8）：根按请求解析（X-Project-Root 头，实时 realpath + 在 --fs-root 内），
// 内存里的 project 只活一次请求。所以"换工程"是前端 reload，不是后端切状态。
import { createServer } from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { AssetError } from './asset.mjs';
import { PathError, resolveRootWithin } from './paths.mjs';
import { ProjectOpError } from './projectops.mjs';
import { ReadError } from './read.mjs';
import { WriteError } from './write.mjs';
import { send } from './http-io.mjs';
import { matchProjectRoute } from './routes-project.mjs';
import { matchAssetRoute } from './routes-asset.mjs';
import { matchDocRoute } from './routes-doc.mjs';

function sendError(res, error) {
  if (error instanceof PathError) {
    return send(res, 400, {
      ok: false,
      errors: [{ path: typeof error.rel === 'string' ? error.rel : '(path)', message: error.message }],
    });
  }
  if (error instanceof ReadError || error instanceof WriteError || error instanceof ProjectOpError || error instanceof AssetError) {
    return send(res, error.status ?? 400, { ok: false, errors: error.issues });
  }
  return send(res, 500, {
    ok: false,
    errors: [{ path: '(writer)', message: String(error && error.message ? error.message : error) }],
  });
}

/**
 * @param {{ root?: string, fsRoot?: string, resolveRoot?: (req: import('node:http').IncomingMessage) => string }} [options]
 *   root 是默认工程根；fsRoot 是允许的边界（默认取 root 的父目录）。
 */
export function createWriterServer(options = {}) {
  const defaultRoot = options.root === undefined ? undefined : path.resolve(options.root);
  const fsRoot =
    options.fsRoot ?? (defaultRoot === undefined ? process.env.HOME ?? process.cwd() : path.dirname(defaultRoot));

  const rootOf =
    options.resolveRoot ??
    ((req) => {
      const header = req.headers['x-project-root'];
      if (typeof header === 'string' && header.trim() !== '') return header;
      if (defaultRoot !== undefined) return defaultRoot;
      return fsRoot;
    });

  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://writer.local');

      // ── 工程层：只碰目录，不进撤销；不要求当前根是个合法工程（新建时它还不存在）
      if (await matchProjectRoute(req, url, { res, fsRoot })) return;

      // ── 文档层：从这里开始才需要"当前工程根"
      // `?root=` 是给 `<img src>` 用的：标签发不出请求头，参考图只能走查询串（头优先）。
      const root = resolveRootWithin(url.searchParams.get('root') ?? rootOf(req), fsRoot);

      // ── 资产层（M3-09 参考图）：字节流进出工程内 `media/`，不进撤销
      if (await matchAssetRoute(req, url, { res, root })) return;

      if (await matchDocRoute(req, url, { res, root, fsRoot })) return;

      send(res, 404, {
        ok: false,
        errors: [
          {
            path: url.pathname,
            message: '文档层 /scene /op /undo，工程层 /fs /init /export，资产 /asset（GET / POST / DELETE）—— 没有别的路由',
          },
        ],
      });
    } catch (error) {
      sendError(res, error);
    }
  });
}

/** 测试与 dev 用：随机端口起一个，返回 url 与 close。 */
export async function startWriterServer(options = {}) {
  const server = createWriterServer(options);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  const url = `http://127.0.0.1:${address.port}`;
  return {
    server,
    url,
    close: () => new Promise((resolve, reject) => server.close((e) => (e ? reject(e) : resolve()))),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { resolveProject } = await import('../tools/project.mjs');
  const { root, fsRoot } = resolveProject(process.argv);
  const port = Number(process.env.PORT ?? 5174);
  createWriterServer({ root, fsRoot }).listen(port, '127.0.0.1', () => {
    console.log(`writer: http://127.0.0.1:${port}  root=${root}  fsRoot=${fsRoot}`);
  });
}
