// B0b1 / B0b2 · 六条路由：文档层 GET /scene · POST /op · POST /undo；工程层 GET /fs · POST /init · POST /export
//
// 两层的分界不是"读还是写"，是**进不进撤销**：文档层进（.bak），工程层不进（arch-5 I9 第 7 条）。
// 后端不存状态（A8）：根按请求解析（X-Project-Root 头，实时 realpath + 在 --fs-root 内），
// 内存里的 project 只活一次请求。所以"换工程"是前端 reload，不是后端切状态。
import { createServer } from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { AssetError, readAsset, removeAsset, saveAsset } from './asset.mjs';
import { deleteProto, duplicateProto, renameProto } from './proto-ops.mjs';
import { listDir } from './fslist.mjs';
import { PathError, resolveRootWithin } from './paths.mjs';
import { ProjectOpError, createProto, exportFilm, initProject } from './projectops.mjs';
import { ReadError, readProject } from './read.mjs';
import { WriteError, undo, writeDoc } from './write.mjs';

const MAX_BODY = 8 * 1024 * 1024;

function send(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'content-type, x-project-root',
    'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
  });
  res.end(body);
}

function sendBytes(res, status, bytes, type) {
  res.writeHead(status, {
    'content-type': type,
    'content-length': bytes.length,
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'content-type, x-project-root',
    'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
  });
  res.end(bytes);
}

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

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) {
      throw new WriteError('请求体超过 8 MB', [
        { path: '(body)', message: 'op 的 doc 是整份文档，但单份文档不该超过 8 MB' },
      ]);
    }
    chunks.push(chunk);
  }
  if (size === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch (error) {
    throw new WriteError('请求体不是合法 JSON', [
      { path: '(body)', message: error.message },
    ]);
  }
}

/** 二进制请求体（参考图上传）：上限比 JSON 宽，9 MB（图片常见 2–8 MB）。 */
async function readBinary(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 9 * 1024 * 1024) {
      throw new AssetError('参考图超过 9 MB：先压一下再传');
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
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

      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          'access-control-allow-origin': '*',
          'access-control-allow-headers': 'content-type, x-project-root',
          'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
        });
        res.end();
        return;
      }

      // ── 工程层：只碰目录，不进撤销；不要求当前根是个合法工程（新建时它还不存在）
      if (req.method === 'GET' && url.pathname === '/fs') {
        const target = url.searchParams.get('path') ?? fsRoot;
        send(res, 200, { ok: true, ...(await listDir(target, fsRoot)) });
        return;
      }

      if (req.method === 'POST' && url.pathname === '/init') {
        const body = await readBody(req);
        if (typeof body.dir !== 'string') {
          throw new ProjectOpError('init 缺 dir', [
            { path: '(init)', message: 'init 的形状是 { dir, title?, output? }' },
          ]);
        }
        send(res, 200, await initProject(body.dir, { fsRoot, title: body.title, output: body.output }));
        return;
      }

      // ── 文档层：从这里开始才需要"当前工程根"
      // `?root=` 是给 `<img src>` 用的：标签发不出请求头，参考图只能走查询串（头优先）。
      const root = resolveRootWithin(url.searchParams.get('root') ?? rootOf(req), fsRoot);

      // ── 资产层（M3-09 参考图）：字节流进出工程内 `media/`，不进撤销
      if (req.method === 'POST' && url.pathname === '/asset') {
        const bytes = await readBinary(req);
        const saved = saveAsset(root, {
          dir: url.searchParams.get('dir') ?? 'media/ref',
          bytes,
          type: req.headers['content-type'] ?? '',
        });
        send(res, 200, { ok: true, path: saved.path, url: saved.path });
        return;
      }

      if (req.method === 'GET' && url.pathname === '/asset') {
        const target = url.searchParams.get('path') ?? '';
        const asset = readAsset(root, target);
        sendBytes(res, 200, asset.bytes, asset.type);
        return;
      }

      if (req.method === 'DELETE' && url.pathname === '/asset') {
        send(res, 200, { ok: true, ...removeAsset(root, url.searchParams.get('path') ?? '') });
        return;
      }

      if (req.method === 'GET' && url.pathname === '/scene') {
        const scene = await readProject(root);
        send(res, 200, { ok: true, ...scene });
        return;
      }

      if (req.method === 'POST' && url.pathname === '/proto') {
        const body = await readBody(req);
        send(res, 200, await createProto(root, { kind: typeof body.kind === 'string' && body.kind !== '' ? body.kind : undefined }));
        return;
      }

      if (req.method === 'POST' && url.pathname === '/proto/duplicate') {
        const body = await readBody(req);
        send(res, 200, await duplicateProto(root, { kind: String(body.kind ?? '') }));
        return;
      }

      if (req.method === 'POST' && url.pathname === '/proto/rename') {
        const body = await readBody(req);
        send(res, 200, await renameProto(root, { kind: String(body.kind ?? ''), next: String(body.next ?? '') }));
        return;
      }

      if (req.method === 'POST' && url.pathname === '/proto/delete') {
        const body = await readBody(req);
        send(res, 200, await deleteProto(root, { kind: String(body.kind ?? '') }));
        return;
      }

      if (req.method === 'POST' && url.pathname === '/op') {
        const body = await readBody(req);
        if (typeof body.file !== 'string') {
          throw new WriteError('op 缺 file', [{ path: '(op)', message: 'op 的形状是 { file, doc, base? }' }]);
        }
        const result = await writeDoc(root, body.file, body.doc, { base: body.base });
        send(res, 200, result);
        return;
      }

      if (req.method === 'POST' && url.pathname === '/undo') {
        const body = await readBody(req);
        if (typeof body.file !== 'string') {
          throw new WriteError('undo 缺 file', [
            { path: '(undo)', message: 'undo 需要 file：后端不记"上一次写的是哪份"（A8）' },
          ]);
        }
        send(res, 200, await undo(root, body.file));
        return;
      }

      if (req.method === 'POST' && url.pathname === '/export') {
        const body = await readBody(req);
        send(res, 200, await exportFilm(root, { mode: body.mode, out: body.out }, { fsRoot }));
        return;
      }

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
