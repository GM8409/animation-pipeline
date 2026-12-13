// M3-09 参考图的二进制资产（工程层，不进撤销）。
//
// 为什么另起路由而不是走 `/op`：`/op` 只收整份 JSON 文档；图片是字节流，塞进 JSON 要 base64
// 多 33% 体积、还要自己管边界。资产落 `media/ref/<hash>.<ext>`，`project.json` 里只留相对路径。
//
// 安全口径与文档层一致：只收工程根相对路径，经 `resolveInside`（拒绝对路径 / '..' / 越界软链），
// 且前缀必须落在 `media/` —— 资产路由不该变成"往工程里任意位置写文件"的口子。
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { resolveInside } from './paths.mjs';

/** 只认这几种图（draw 的 `accept` 同口径）。 */
const TYPE_EXT = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
};
const EXT_TYPE = Object.fromEntries(Object.entries(TYPE_EXT).map(([type, ext]) => [ext, type]));
const MAX_ASSET = 12 * 1024 * 1024;
const ASSET_PREFIX = 'media/';

export class AssetError extends Error {
  constructor(message, issues) {
    super(message);
    this.name = 'AssetError';
    this.status = 400;
    this.issues = issues ?? [{ path: '(asset)', message }];
  }
}

const inMedia = (rel) => typeof rel === 'string' && rel.replace(/\\/g, '/').startsWith(ASSET_PREFIX);

/** 存一份资产：`{ dir: 'media/ref', bytes, type }` → `{ path, type }`（path 是工程根相对路径）。 */
export function saveAsset(rootDir, { dir = 'media/ref', bytes, type }) {
  if (!Buffer.isBuffer(bytes) || bytes.length === 0) throw new AssetError('资产是空文件');
  if (bytes.length > MAX_ASSET) throw new AssetError(`资产超过 ${MAX_ASSET / 1024 / 1024} MB`);
  const ext = TYPE_EXT[type];
  if (ext === undefined) throw new AssetError(`不认的图片类型：${type}`);
  const dirRel = String(dir).replace(/\\/g, '/').replace(/\/+$/, '');
  if (!inMedia(`${dirRel}/`)) throw new AssetError(`资产目录必须在 ${ASSET_PREFIX} 下：${dirRel}`);
  const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 16);
  const rel = `${dirRel}/${hash}${ext}`;
  const abs = resolveInside(rootDir, rel);
  mkdirSync(path.dirname(abs), { recursive: true });
  writeFileSync(abs, bytes);
  return { path: rel, type };
}

/** 读一份资产；类型按扩展名回，读不到抛 AssetError（不是 500）。 */
export function readAsset(rootDir, relPath) {
  if (!inMedia(relPath)) throw new AssetError(`资产路径必须在 ${ASSET_PREFIX} 下：${relPath}`);
  const abs = resolveInside(rootDir, relPath);
  if (!existsSync(abs)) throw new AssetError(`资产不存在：${relPath}`);
  const ext = path.extname(abs).toLowerCase();
  return { bytes: readFileSync(abs), type: EXT_TYPE[ext] ?? 'application/octet-stream' };
}

/** 删一份资产；本来就不在也算成功（参考图"移除"不该因为重复点而报错）。 */
export function removeAsset(rootDir, relPath) {
  if (!inMedia(relPath)) throw new AssetError(`资产路径必须在 ${ASSET_PREFIX} 下：${relPath}`);
  const abs = resolveInside(rootDir, relPath);
  if (existsSync(abs)) rmSync(abs);
  return { path: relPath };
}

