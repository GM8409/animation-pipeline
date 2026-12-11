// B3d · 四种模式的枚举（arch-4 G6：可枚举，不在表里的就是不存在）
//
// `saveAs` 与 `export` 是同一个路由（`POST /export`，`mode:'project' | 'film'`）：
// 区别只在"写空目录/拷工程"还是"调编译出片"。**它们不是两套接口**，而是同一个动作的
// 两个意图；在界面上分两个 tab，是因为用户心里就是两件事。
export type Mode = 'open' | 'new' | 'export' | 'saveAs';

export const MODES: readonly { readonly id: Mode; readonly label: string; readonly hint: string }[] = [
  { id: 'open', label: '打开', hint: '点一个带 ▣ 的目录' },
  { id: 'new', label: '新建', hint: '进空目录，起个片名' },
  { id: 'export', label: '出片', hint: '调编译（B5c 前会失败）' },
  { id: 'saveAs', label: '另存', hint: '拷整份工程到空目录' },
];
