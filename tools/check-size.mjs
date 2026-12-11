#!/usr/bin/env node
// B0c · 尺寸门禁 —— 目前是**故意红**的占位（理由同 check-layers.mjs）。
//
// 硬线（arch-6 ②）：单文件 400 行 / 单函数 80 行 / 单文件导出 8 个。
// 实现时注意 R18：包装脚本的退出码不许写在 if 块里被提前展开。

console.error('[check-size] 未实现（B0c 段）。这是故意的红，不是坏了。');
console.error('  要做：走一遍源码树，数行/数导出；函数长度先按括号计数（不引 AST 依赖）');
console.error('        每条失败信息必须给出修法（拆成哪两个文件），写不出修法的门禁不算想清楚');
process.exit(1);
