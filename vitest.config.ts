import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    // 默认 node；需要 DOM 的用例在文件头加 // @vitest-environment happy-dom
    environment: 'node',
    // 会写文件的集成测试按顺序跑，不并行（arch-6 J1：.bak 会被多 worker 互相覆盖）
    fileParallelism: false,
  },
});
