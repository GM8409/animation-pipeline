import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolveProject } from './tools/project.mjs';

// 工程根的唯一真源在 tools/project.mjs（arch-5 I9）。
// dev 时缺省落到 projects/demo；writer / compile 各走自己的 argv，但用的是同一个解析函数。
const project = resolveProject(process.argv, { fallback: 'projects/demo' });

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@contract': '/contract',
      '@runtime': '/runtime',
      '@host': '/host',
    },
  },
  server: {
    fs: {
      // 工程可以在仓库外，所以必须显式放行（远程 Linux 上尤其重要）
      allow: [process.cwd(), project.root, ...project.allow],
    },
  },
  build: {
    rollupOptions: {
      input: {
        app: 'host/app/index.html',
        play: 'host/play/index.html',
      },
    },
  },
});
