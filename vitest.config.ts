import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    // 默认 node；需要 DOM 的用例在文件头加 // @vitest-environment happy-dom
    environment: 'node',
    // 会写文件的集成测试按顺序跑，不并行（arch-6 J1：.bak 会被多 worker 互相覆盖）
    fileParallelism: false,
    // 复用同一个 worker 跑完所有文件：省掉每个文件 ~0.8 s 的启动（J1 的 20 s 预算靠这条）。
    // 前提是我们没有模块级可变状态；fileParallelism:false 保证文件之间仍不并行。
    isolate: false,
  },
});
