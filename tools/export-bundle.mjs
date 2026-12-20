// 把 host/export/main.ts 打成一段传统 IIFE 脚本（不写盘、不产出额外文件），供单 HTML 内联。
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
let cached = null;

/** Vite 8 `build({ write:false })` 返回结构在不同版本可能是对象或数组；统一抽出 chunk.code。 */
function extractChunks(result) {
  const outputs = Array.isArray(result) ? result : [result];
  const chunks = [];
  for (const out of outputs) {
    for (const item of out?.output ?? []) {
      if (item?.type === 'chunk') chunks.push(item.code);
    }
  }
  return chunks.join('\n');
}

/** 打包导出播放器 JS（进程内缓存；改播放器源码后重启 writer 即可生效）。 */
export async function bundlePlayerJs() {
  if (cached !== null) return cached;
  const { build } = await import('vite');
  const result = await build({
    configFile: false,
    root: REPO_ROOT,
    logLevel: 'silent',
    build: {
      write: false,
      target: 'es2020',
      minify: true,
      sourcemap: false,
      lib: {
        entry: path.join(REPO_ROOT, 'host', 'export', 'main.ts'),
        formats: ['iife'],
        name: 'FilmExport',
        fileName: () => 'player.js',
      },
    },
  });
  const code = extractChunks(result);
  if (code.trim() === '') throw new Error('导出播放器脚本打包为空');
  cached = code.replace(/<\/script/gi, '<\\/script');
  return cached;
}