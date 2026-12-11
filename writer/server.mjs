// B0b1 · 文档层三路由：GET /scene · POST /op · POST /undo（arch-5 I9 第 7 条）
//
// 这一层只碰"工程内的文档"。GET /fs、POST /init、POST /export 属工程层（B0b2），不进撤销。
// 后端不存状态（A8）：根按请求解析（X-Project-Root 头，实时 realpath + 在 --fs-root 内），
// 内存里的 project 只活一次请求。所以"换工程"是前端 reload，不是后端切状态。
import { createServer } from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PathError, resolveRootWithin } from './paths.mjs';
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
    'access-control-allow-methods': 'GET, POST, OPTIONS',
  });
  res.end(body);
}

function sendError(res, error) {
  if (error instanceof PathError) {
    return send(res, 400, {
      ok: false,
      errors: [{ path: typeof error.rel === 'string' ? error.rel : '(path)', message: error.message }],
    });
  }
  if (error instanceof ReadError || error instanceof WriteError) {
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
          'access-control-allow-methods': 'GET, POST, OPTIONS',
        });
        res.end();
        return;
      }

      const root = resolveRootWithin(rootOf(req), fsRoot);

      if (req.method === 'GET' && url.pathname === '/scene') {
        const scene = await readProject(root);
        send(res, 200, { ok: true, ...scene });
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

      send(res, 404, {
        ok: false,
        errors: [{ path: url.pathname, message: '文档层只有 /scene /op /undo 三条路由' }],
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
