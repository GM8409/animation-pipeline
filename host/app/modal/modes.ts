// B3d · 三种模式的枚举（arch-4 G6：可枚举，不在表里的就是不存在）
//
// 2026-12-18 洗牌：成片编译链路随旧剪辑渲染一起移除，面板只保留打开 / 新建 / 另存工程。
export type Mode = 'open' | 'new' | 'saveAs';

export const MODES: readonly { readonly id: Mode; readonly label: string; readonly hint: string }[] = [
  { id: 'open', label: '打开', hint: '点带「工程」标记的文件夹直接打开' },
  { id: 'new', label: '新建', hint: '进空目录，起个片名' },
  { id: 'saveAs', label: '另存', hint: '拷整份工程到空目录' },
];
