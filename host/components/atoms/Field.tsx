// B3c · 原子层：标签 + 内容（一行）
//
// 只有布局，没有业务。标签列宽写死：数值面板里"对齐"比"每个标签都刚好"重要，
// 宽度随内容变会让输入框在切换选中时左右跳。
import type { ReactNode } from 'react';

export function Field({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '2px 0' }}>
      <span style={{ width: 56, flex: 'none', color: '#8a8a96' }}>{label}</span>
      {children}
    </label>
  );
}
