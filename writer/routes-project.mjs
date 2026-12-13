// 工程层路由：只碰目录、不进撤销，因此在"当前工程根"解析之前就能接；OPTIONS 预检也在这一层。
// 不要求当前根是个合法工程（新建时它还不存在）。
import { ProjectOpError, initProject } from './projectops.mjs';
import { listDir } from './fslist.mjs';
import { readBody, send } from './http-io.mjs';

/** 接住工程层请求就返回 true；没接住交给下一层。 */
export async function matchProjectRoute(req, url, { res, fsRoot }) {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'content-type, x-project-root',
      'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
    });
    res.end();
    return true;
  }

  if (req.method === 'GET' && url.pathname === '/fs') {
    const target = url.searchParams.get('path') ?? fsRoot;
    send(res, 200, { ok: true, ...(await listDir(target, fsRoot)) });
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/init') {
    const body = await readBody(req);
    if (typeof body.dir !== 'string') {
      throw new ProjectOpError('init 缺 dir', [
        { path: '(init)', message: 'init 的形状是 { dir, title?, output? }' },
      ]);
    }
    send(res, 200, await initProject(body.dir, { fsRoot, title: body.title, output: body.output }));
    return true;
  }

  return false;
}
