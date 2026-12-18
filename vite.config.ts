import os from 'node:os';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolveProject } from './tools/project.mjs';

// 工程根的唯一真源在 tools/project.mjs。
// 2026-12-18 洗牌：页面只保留绘画台（host/paint）；工程根缺省落当前目录，具体工程由页面里的路径面板选择。
const project = resolveProject(process.argv, { fallback: process.cwd(), ignorePositionals: true });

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
        paint: 'host/paint/index.html',
      },
    },
  },
});
