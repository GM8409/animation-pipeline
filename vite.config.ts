import os from 'node:os';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolveProject } from './tools/project.mjs';

// 工程根的唯一真源在 tools/project.mjs（arch-5 I9）。
// dev 时缺省落到 projects/demo；writer / compile 各走自己的 argv，但用的是同一个解析函数。
// vite 自己也有 --port 这类参数，位置参数不能当工程名读（否则工程根会变成 <cwd>/5188）。
const project = resolveProject(process.argv, { fallback: 'projects/demo', ignorePositionals: true });

export default defineConfig({
  plugins: [react()],
  // 放映页要按工程相对路径 import() 工程里的 code.js（H5 的 dev 那条路），
  // 所以工程根必须在构建期就注入进来，不能让前端猜。
  define: { __PROJECT_ROOT__: JSON.stringify(project.root) },
  resolve: {
    alias: {
      '@contract': '/contract',
      '@runtime': '/runtime',
      '@host': '/host',
      '@app': '/host/app',
      '@paint': '/host/paint',
      '@components': '/host/components',
    },
  },
  server: {
    fs: {
      // 工程可以在仓库外，所以必须显式放行（远程 Linux 上尤其重要）；
      // 行为测试把夹具拷到系统临时目录，引擎 code.js 走 /@fs/ 取，临时目录也要放行。
      allow: [process.cwd(), project.root, ...project.allow, os.tmpdir()],
    },
  },
  build: {
    rollupOptions: {
      input: {
        app: 'host/app/index.html',
        paint: 'host/paint/index.html',
        play: 'host/play/index.html',
        cam: 'host/cam/index.html',
      },
    },
  },
});
