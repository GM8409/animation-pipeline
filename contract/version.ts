// B0a · SCHEMA_VERSION
//
// 加法（旧数据仍合法且意思不变）不动这个数；破坏性变更才 +1，
// 且必须同时交 tools/migrate/v{n}-to-v{n+1}.mjs 与 golden 用例（arch-0 A14 / arch-6 ⑧）。
export const SCHEMA_VERSION = 1;
