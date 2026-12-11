#!/usr/bin/env node
// B0c · 结构门禁 —— 目前是**故意红**的占位。
//
// 为什么不留一个 exit 0 的空壳：占位门禁报绿比不写门禁更贵（R22：draw 的门禁
// 因为退出码被 if 块吃掉，几个月"绿"全部不可信）。所以在实现之前，它必须红。

const SELF = process.argv.includes('--self-test');

console.error('[check-layers] 未实现（B0c 段）。这是故意的红，不是坏了。');
console.error('  要做：扫 import 图 → contract/runtime/host/writer 单向 + host/app 与 host/cam 互不 import');
console.error('        + .tsx 只许出现在 host/components|app|cam|play');
console.error(`  --self-test 分支：尚未实现（本次调用${SELF ? '带' : '未带'}该参数）`);
process.exit(1);
